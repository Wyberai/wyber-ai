import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = async (name, extra) => { const s = (await ok('/api/public/practice', 'GET', null, out)).slots[0]; return { name, programme: 'Sleep programme', story: 's', date: s.date, time: s.time, phone: '1', email: 'd@example.test', ...extra } }
const act = (b) => ok(`/api/clients/${C}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/clients/${C}`, 'POST', b)
const see = () => ok('/api/public/me/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/me/' + token, 'POST', b, out)
const agree = (extra) => ({ what: 'agree', goal: 'Asleep by eleven', score: 3, sessions: 2, price: 6000, ...extra })

await test('screening stops an agreement without a doctor', async () => {
  const r = await ok('/api/public/clients', 'POST', await body('Ann', { screen: ['Epilepsy'] }), out)
  token = r.token
  assert.equal(r.flagged, true)
  sam = await h.staff()
  C = (await ok('/api/practice')).clients[0].id
  await no(agree())
  await act(agree({ cleared: true }))
  await no({ what: 'decline', advice: 'x' })
})
await test('one session at a time, with a recording', async () => {
  let v = await see()
  assert.equal(v.canBook, true)
  await say({ what: 'book', date: v.slots[0].date, time: v.slots[0].time })
  v = await see()
  await refused(409, '/api/public/me/' + token, 'POST', { what: 'book', date: v.appointments[0].date, time: '15:00' }, out)
  const a = v.appointments[0]
  await no({ what: 'done', appointment: a.id, script: 'Rest' })
  time = new Date(a.date + 'T16:00:00')
  await act({ what: 'done', appointment: a.id, script: 'Rest easily', note: 'private words' })
  v = await see()
  assert.equal(v.appointments[0].script, 'Rest easily')
  assert.ok(!JSON.stringify(v).includes('private words'))
})
await test('nightly scores, one a day', async () => {
  await say({ what: 'log', score: 4, listened: false })
  const v = await say({ what: 'log', score: 6, listened: true })
  assert.deepEqual([v.logs.length, v.logs[0].score], [1, 6])
  await refused(400, '/api/public/me/' + token, 'POST', { what: 'log', score: 11 }, out)
  await act({ what: 'finish' })
  await refused(409, '/api/public/me/' + token, 'POST', { what: 'log', score: 5 }, out)
  token = (await ok('/api/public/clients', 'POST', await body('Zed'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('talk_slots', {})).content[0].text; assert.ok(t.includes('09:30') && !t.includes('Zed')) })
await h.screens([['Admin', 'API keys'], ['Clients', 'Zed']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
