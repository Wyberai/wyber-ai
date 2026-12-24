import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let S, token, sam
const out = { cookie: '' }
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const body = (i, half = 'Morning') => ({ session: S.sessions[i].id, date: '2027-04-10', half, name: 'N', email: 'n@example.test', place: 'Home' })
const enquire = async (i, half) => (await ok('/api/public/shoots', 'POST', body(i, half), out)).token
const act = (t, b) => ok('/api/public/shoot/' + t, 'POST', b, out)
const mine = () => ok('/api/public/shoot/' + token, 'GET', null, out)
const list = async () => (await ok('/api/shoots')).shoots
const own = (sid, b) => ok(`/api/shoots/${sid}`, 'POST', b)

await test('enquiries do not block; accepted quotes do', async () => {
  S = await ok('/api/public/studio', 'GET', null, out)
  token = await enquire(0)
  const other = await enquire(1)
  const [a, b] = await list()
  await own(a.id, { what: 'quote', price: 18000, picks: 2 })
  await own(b.id, { what: 'quote', price: 24000, picks: 2 })
  await act(token, { what: 'accept' })
  await refused(409, '/api/public/shoot/' + other, 'POST', { what: 'accept' }, out)
  await refused(409, '/api/public/shoots', 'POST', body(3), out)
  await enquire(0, 'Afternoon')
})
await test('gallery pick limit', async () => {
  sam = await h.staff()
  const a = (await list()).find((s) => s.state === 'booked')
  await refused(409, `/api/shoots/${a.id}`, 'POST', { what: 'deliver' })
  await refused(400, `/api/shoots/${a.id}/frames`, 'POST', { data: 'data:text/html;base64,AAAA' }, { cookie: sam })
  for (let i = 0; i < 3; i++) await ok(`/api/shoots/${a.id}/frames`, 'POST', { data: PIXEL }, { cookie: sam })
  assert.equal((await mine()).frames.length, 0)
  await refused(403, `/api/shoots/${a.id}`, 'POST', { what: 'deliver' }, { cookie: sam })
  await own(a.id, { what: 'deliver' })
  const f = (await mine()).frames
  await refused(409, '/api/public/shoot/' + token, 'POST', { what: 'done' }, out)
  await act(token, { what: 'fav', frame: f[0].id })
  await act(token, { what: 'fav', frame: f[1].id })
  await refused(409, '/api/public/shoot/' + token, 'POST', { what: 'fav', frame: f[2].id }, out)
  await act(token, { what: 'fav', frame: f[1].id })
  await act(token, { what: 'fav', frame: f[2].id })
  assert.equal((await act(token, { what: 'done' })).state, 'chosen')
  await refused(409, '/api/public/shoot/' + token, 'POST', { what: 'fav', frame: f[1].id }, out)
  const g = await ok(`/api/shoots/${a.id}`)
  assert.deepEqual(g.frames.filter((x) => x.fav).map((x) => x.n), [1, 3])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('studio_diary', {})).content[0].text.includes('@')) })
await h.screens([['Rates', 'Small wedding'], ['Admin', 'API keys'], ['Shoots', 'Family hour']], { start: '/?admin', publicPages: ['/?shoot=' + token] })
await h.done()
