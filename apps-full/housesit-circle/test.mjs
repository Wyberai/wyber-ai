import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, S
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', street: 's' }, out)).token
const me = (t) => ok('/api/public/home/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/home/' + t, 'POST', body, out) : ok('/api/public/home/' + t, 'POST', body, out))
const vouch = async (name) => ok(`/api/homes/${(await ok('/api/circle')).homes.find((x) => x.name === name).id}/vouch`, 'POST', { on: true })
const ask = (t, starts, ends, status) => act(t, { action: 'ask', starts, ends }, status)

await test('vouched, with a care sheet and enough points', async () => {
  a = await join('ann'); b = await join('bob')
  await ask(a, '2027-03-05', '2027-03-07', 403)
  await vouch('ann'); await vouch('bob')
  await ask(a, '2027-03-05', '2027-03-07', 400)
  await act(a, { action: 'care', care: 'SECRET key under pot' })
  await ask(a, '2027-03-05', '2027-03-20', 402)
  await ask(a, '2027-03-05', '2027-03-07')
  assert.equal((await me(a)).free, 7)
  const w = (await me(b)).wanted
  assert.ok(!JSON.stringify(w).includes('SECRET'))
  S = w[0].id
})
await test('agree, hand over keys, care sheet shown', async () => {
  await act(a, { action: 'offer', sit: S }, 403)
  await act(b, { action: 'offer', sit: S })
  assert.ok((await me(b)).sits[0].care.includes('SECRET'))
  await act(b, { action: 'keys', sit: S }, 409)
  await act(a, { action: 'keys', sit: S })
  await act(b, { action: 'keys', sit: S })
  await act(a, { action: 'keys', sit: S }, 409)
})
await test('visits logged; points follow the visits', async () => {
  await act(b, { action: 'visit', sit: S, note: 'early' }, 409)
  time = new Date('2027-03-05T18:00:00')
  await act(b, { action: 'visit', sit: S, note: 'fine' })
  await act(a, { action: 'finish', sit: S }, 409)
  time = new Date('2027-03-07T18:00:00')
  assert.equal((await ok('/api/circle')).sits[0].missed, true)
  await act(b, { action: 'visit', sit: S, note: 'fine again' })
  await act(a, { action: 'finish', sit: S, thanks: 'Lovely' })
  assert.deepEqual([(await me(a)).points, (await me(b)).points], [8, 12])
  await act(a, { action: 'keys', sit: S })
  assert.equal((await me(a)).sits[0].keys, 'returned')
})
await test('MCP', async () => { await ask(b, '2027-03-10', '2027-03-11', 400); await act(b, { action: 'care', care: 'fish' }); await ask(b, '2027-03-10', '2027-03-11'); const mcp = await h.mcp(); assert.ok((await mcp('sits_wanted', {})).content[0].text.includes('2027-03-10')) })
await h.screens([['Homes', 'sits done'], ['Settings', 'Webhooks'], ['Sits', 'bob']], { publicPages: ['/?join', '/?home=' + a] })
await h.done()
