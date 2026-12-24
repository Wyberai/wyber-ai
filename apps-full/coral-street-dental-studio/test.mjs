import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = async (name, extra) => { const s = (await ok('/api/public/studio', 'GET', null, out)).slots[0]; return { name, want: 'Clear aligners', date: s.date, time: s.time, born: '1990-01-01', phone: '1', email: 'p@example.test', ...extra } }
const act = (b) => ok(`/api/patients/${P}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/patients/${P}`, 'POST', b)
const mine = () => ok('/api/public/plan/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/plan/' + token, 'POST', b, out)

await test('adults, one per slot', async () => {
  await refused(400, '/api/public/patients', 'POST', await body('kid', { born: '2015-01-01' }), out)
  const first = await body('Ann Lee')
  token = (await ok('/api/public/patients', 'POST', first, out)).token
  await refused(409, '/api/public/patients', 'POST', { ...first, name: 'x' }, out)
})
await test('every price written before agreeing', async () => {
  sam = await h.staff()
  P = (await ok('/api/chair')).patients[0].id
  await no({ what: 'send', months: 3, stages: 3 })
  await act({ what: 'item', name: 'Aligners', price: 90000, why: 'w' })
  await act({ what: 'item', name: 'Whitening', price: 20000, why: 'w', optional: true })
  assert.equal((await mine()).items.length, 0)
  await act({ what: 'send', months: 3, stages: 3 })
  let v = await mine()
  assert.deepEqual([v.total, v.monthly, v.email], [90000, 30000, undefined])
  v = await say({ what: 'choose', item: v.items[1].id, chosen: true })
  assert.equal(v.total, 110000)
  await refused(409, '/api/public/plan/' + token, 'POST', { what: 'choose', item: v.items[0].id, chosen: false }, out)
  await refused(400, '/api/public/plan/' + token, 'POST', { what: 'agree', signature: 'Someone' }, out)
  await no({ what: 'payment', amount: 100 })
  await say({ what: 'agree', signature: 'ann lee' })
  await no({ what: 'item', name: 'More', price: 1, why: 'w' })
})
await test('stages wait for instalments', async () => {
  await act({ what: 'stage', next: '2027-04-10' })
  await no({ what: 'stage', next: '2027-05-10' })
  await act({ what: 'payment', amount: 73334 })
  await act({ what: 'stage', next: '2027-05-10' })
  await refused(400, `/api/patients/${P}`, 'POST', { what: 'payment', amount: 99999999 })
  await act({ what: 'payment', amount: 36666 })
  await act({ what: 'stage' })
  assert.equal((await mine()).state, 'retain')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('consult_slots', {})).content[0].text; assert.ok(t.includes('09:00') && !t.includes('@')) })
await h.screens([['Owing', 'Nothing owing'], ['Admin', 'API keys'], ['Patients', 'Ann Lee']], { start: '/?admin', publicPages: ['/?plan=' + token] })
await h.done()
