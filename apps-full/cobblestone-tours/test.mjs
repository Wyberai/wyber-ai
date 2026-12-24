import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let W, token, sam
const out = { cookie: '' }
const walks = async () => (await ok('/api/public/walks', 'GET', null, out)).walks
const body = (w, adults, extra) => ({ walk: w.id, date: w.dates[0].date, adults, name: 'N', email: 'n@example.test', ...extra })
const book = async (w, a, e) => (await ok('/api/public/tickets', 'POST', body(w, a, e), out)).token
const mine = (t = token) => ok('/api/public/ticket/' + t, 'GET', null, out)

await test('twelve places and child prices', async () => {
  W = await walks()
  const harbour = W.find((w) => w.name === 'Harbour stories')
  assert.equal(harbour.dates[0].date, '2027-03-11')
  token = await book(harbour, 2, { children: 2 })
  assert.equal((await mine()).total, 4200)
  await refused(409, '/api/public/tickets', 'POST', body(harbour, 9), out)
  await book(harbour, 8)
})
await test('a private tour is one group', async () => {
  const p = W.find((w) => w.private)
  const t = await book(p, 4)
  assert.equal((await mine(t)).total, 8500)
  await refused(409, '/api/public/tickets', 'POST', body(p, 1), out)
})
await test('check in on the day, then review', async () => {
  sam = await h.staff()
  const code = (await mine()).code
  await refused(409, '/api/checkin', 'POST', { code })
  await refused(409, '/api/public/ticket/' + token, 'POST', { what: 'review', stars: 5 }, out)
  time = new Date('2027-03-11T10:45:00')
  assert.equal((await ok('/api/checkin', 'POST', { code: ' ' + code.toLowerCase() }, { cookie: sam })).people, 4)
  await refused(409, '/api/checkin', 'POST', { code })
  await ok('/api/public/ticket/' + token, 'POST', { what: 'review', stars: 4, review: 'Great' }, out)
  assert.deepEqual([(await walks()).find((w) => w.name === 'Harbour stories').stars], [4])
  const r = (await ok('/api/guides')).reviews[0]
  await refused(403, `/api/reviews/${r.id}`, 'POST', {}, { cookie: sam })
  await ok(`/api/reviews/${r.id}`, 'POST', {})
  assert.equal((await walks()).find((w) => w.name === 'Harbour stories').count, 0)
})
await test('calling a walk off tells everyone', async () => {
  const ghost = (await walks()).find((w) => w.name === 'Ghost lanterns')
  const t = await book(ghost, 2)
  await ok('/api/outings/guide', 'POST', { walk: ghost.id, date: ghost.dates[0].date }, { cookie: sam })
  assert.equal((await mine(t)).guide, 'Sam Staff')
  await ok('/api/outings/cancel', 'POST', { walk: ghost.id, date: ghost.dates[0].date, why: 'Storm' })
  assert.equal((await mine(t)).state, 'called off')
  assert.notEqual((await walks()).find((w) => w.id === ghost.id).dates[0].date, ghost.dates[0].date)
  assert.ok((await ok('/api/outbox')).some((m) => m.subject.includes('called off')))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('walk_places', {})).content[0].text.includes('Food alleys')) })
await h.screens([['Walks', 'Brewery route'], ['Reviews', 'Great'], ['Admin', 'API keys'], ['Fountain', 'Private tour']], { start: '/?admin', publicPages: ['/?ticket=' + token] })
await h.done()
