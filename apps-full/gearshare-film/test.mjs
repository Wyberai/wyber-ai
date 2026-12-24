import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cam, lender, renter, other
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', area: 'a' }, out)).token
const me = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const hq = () => ok('/api/hq')
const verify = async (name) => ok(`/api/members/${(await hq()).members.find((m) => m.name === name).id}/verify`, 'POST', {})
const ask = (t, starts, ends, status) => act(t, { action: 'ask', item: cam, starts, ends, purpose: 'p' }, status)

await test('lend without checks, hire only when checked', async () => {
  lender = await join('len'); renter = await join('ren'); other = await join('oth')
  await act(lender, { action: 'list', name: 'Cam', kind: 'Camera', day_rate: 1000, value: 50000, includes: 'body' })
  cam = (await me(lender)).mine[0].id
  await ask(renter, '2027-03-02', '2027-03-11', 403)
  await verify('ren'); await verify('oth'); await verify('len')
  await ask(lender, '2027-03-02', '2027-03-02', 409)
  await ask(renter, '2027-03-02', '2027-03-11')
  await ask(other, '2027-03-05', '2027-03-06')
  const r = (await me(renter)).hiring[0]
  assert.deepEqual([r.days, r.fee, r.service], [10, 6000, 720])
})
await test('accepting declines clashing requests', async () => {
  const x = (await me(lender)).requests.find((r) => r.renter_name === 'ren')
  await act(renter, { action: 'accept', hire: x.id }, 409)
  await act(other, { action: 'cancel', hire: x.id }, 404)
  await act(lender, { action: 'accept', hire: x.id })
  assert.equal((await me(other)).hiring[0].state, 'declined')
  await ask(other, '2027-03-11', '2027-03-12', 409)
})
await test('condition out and in, late days, claim decided', async () => {
  const x = (await me(lender)).requests.find((r) => r.state === 'accepted')
  await act(lender, { action: 'out', hire: x.id, note: 'n' }, 409)
  time = new Date('2027-03-02T10:00:00')
  await act(lender, { action: 'out', hire: x.id, note: 'clean' })
  time = new Date('2027-03-13T10:00:00')
  assert.equal((await hq()).hires.find((r) => r.id === x.id).late, true)
  await ask(other, '2027-03-13', '2027-03-14', 409)
  await act(lender, { action: 'in', hire: x.id, note: 'cracked', claim: 60000 }, 400)
  await act(lender, { action: 'in', hire: x.id, note: 'cracked', claim: 9000 })
  assert.equal((await me(renter)).hiring[0].fee, 8000)
  await refused(400, `/api/hires/${x.id}/settle`, 'POST', { amount: 10000 })
  await ok(`/api/hires/${x.id}/settle`, 'POST', { amount: 5000 })
})
await test('closed accounts are locked out', async () => {
  const id_ = (await hq()).members.find((m) => m.name === 'oth').id
  await ok(`/api/members/${id_}/ban`, 'POST', { on: true })
  await refused(403, '/api/public/me/' + other, 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('find_kit', { kind: 'Camera' })).content[0].text.includes('example.test')) })
await h.screens([['Members', 'Area'], ['Settings', 'Webhooks'], ['Hires', 'Service fees earned']], { publicPages: ['/?kit', '/?me=' + renter] })
await h.done()
