import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, maker, big, pot, S
const out = { cookie: '' }
const gallery = () => ok('/api/public/gallery', 'GET', null, out)
const body = (work, extra) => ({ work, name: 'Kit', phone: '1', email: 'k@example.test', delivery: 'collect', ...extra })
const sale = (b) => ok(`/api/sales/${S}`, 'POST', b, { cookie: sam })

await test('each piece reserved once', async () => {
  await ok('/api/makers', 'POST', { name: 'Hana', share: 60 })
  maker = (await ok('/api/office')).makers[0].id
  for (const [title, price] of [['Big', 60000], ['Pot', 4000]]) await ok('/api/works', 'POST', { maker, title, medium: 'Painting', price, size: 's' })
  const w = (await gallery()).works
  big = w.find((x) => x.title === 'Big').id; pot = w.find((x) => x.title === 'Pot').id
  await refused(400, '/api/public/reserve', 'POST', body(pot, { months: 3 }), out)
  await refused(400, '/api/public/reserve', 'POST', body(big, { delivery: 'deliver' }), out)
  await ok('/api/public/reserve', 'POST', body(pot), out)
  await refused(409, '/api/public/reserve', 'POST', body(pot), out)
  token = (await ok('/api/public/reserve', 'POST', body(big, { months: 3, delivery: 'deliver', address: '1 Quay' }), out)).token
})
await test('unpaid holds lapse, paid ones stay', async () => {
  sam = await h.staff()
  S = (await ok('/api/office')).sales.find((s) => s.title === 'Big').id
  await refused(400, `/api/sales/${S}`, 'POST', { what: 'payment', amount: 100 })
  await sale({ what: 'payment', amount: 20834 })
  time = new Date('2027-03-20T09:00:00')
  const w = (await gallery()).works
  assert.deepEqual([w.find((x) => x.id === pot).state, w.find((x) => x.id === big).state], ['wall', 'held'])
})
await test('leaves when paid, then the maker is owed', async () => {
  await refused(409, `/api/sales/${S}`, 'POST', { what: 'sent' })
  await refused(409, `/api/sales/${S}`, 'POST', { what: 'release' })
  await refused(409, `/api/makers/${maker}/settle`, 'POST', {})
  await sale({ what: 'payment', amount: 41666 })
  assert.equal((await ok('/api/office')).makers[0].due, 36000)
  await sale({ what: 'sent' })
  await refused(403, `/api/makers/${maker}/settle`, 'POST', {}, { cookie: sam })
  await ok(`/api/makers/${maker}/settle`, 'POST', {})
  assert.equal((await ok('/api/office')).makers[0].due, 0)
})
await test('openings have limited places', async () => {
  await ok('/api/events', 'POST', { title: 'Winter Light', date: '2027-04-01', places: 3 }, { cookie: sam })
  const e = (await gallery()).events[0].id
  const come = (email, people) => ({ event: e, name: 'n', email, people })
  await ok('/api/public/visit', 'POST', come('a@example.test', 2), out)
  await refused(409, '/api/public/visit', 'POST', come('a@example.test', 1), out)
  await refused(409, '/api/public/visit', 'POST', come('b@example.test', 2), out)
  token = (await ok('/api/public/reserve', 'POST', body(pot), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('works_for_sale', {})).content[0].text; assert.ok(!t.includes('Big') && !t.includes('@')) })
await h.screens([['Wall', 'Hang a piece'], ['Makers', 'Hana'], ['Admin', 'API keys'], ['Sales', 'Pot']], { start: '/?admin', publicPages: ['/?sale=' + token] })
await h.done()
