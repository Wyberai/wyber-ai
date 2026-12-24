import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, c
const view = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const make = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test', area: 'x' }, out)).token
const add = (t, title) => act(t, { action: 'list', title, category: 'tops', size: 'M', condition: 'good' })
const idOf = async (t, title) => { const v = await view(t); return [...v.items, ...v.rail].find((i) => i.title === title).id }

await test('you can only give what is yours and free', async () => {
  ;[a, b, c] = [await make('ann'), await make('ben'), await make('cat')]
  await add(a, 'A1'); await add(b, 'B1'); await add(c, 'C1')
  await act(a, { action: 'offer', want: await idOf(a, 'B1'), give: await idOf(a, 'C1') }, 403)
  await act(a, { action: 'offer', want: await idOf(a, 'B1'), give: await idOf(a, 'A1') })
  await act(a, { action: 'offer', want: await idOf(a, 'C1'), give: await idOf(a, 'A1') }, 409)
  await act(c, { action: 'offer', want: await idOf(c, 'B1'), give: await idOf(c, 'C1') })
})
await test('saying yes closes the other offers and shares contacts', async () => {
  const offers = (await view(b)).offers
  assert.equal(offers.length, 2)
  assert.equal(offers[0].contact, null)
  await act(c, { action: 'accept', offer: offers.find((o) => o.with === 'ann').id }, 404)
  const after = await act(b, { action: 'accept', offer: offers.find((o) => o.with === 'ann').id })
  assert.equal(after.offers.length, 1)
  assert.equal(after.offers[0].contact, 'ann@example.test')
  assert.equal((await view(c)).items[0].state, 'listed')
})
await test('done only when both say it arrived', async () => {
  const o = (await view(a)).offers[0].id
  await act(a, { action: 'arrived', offer: o })
  assert.equal((await view(a)).offers[0].state, 'agreed')
  await act(b, { action: 'arrived', offer: o })
  assert.equal((await view(a)).swaps, 1)
  assert.ok(!(await view(c)).rail.some((i) => i.title === 'A1' || i.title === 'B1'))
})
await test('reports are moderated; the public rail has no contacts', async () => {
  await act(a, { action: 'report', item: await idOf(a, 'C1'), why: 'spam' })
  await ok('/api/reports/' + (await ok('/api/club')).reports[0].id, 'POST', { outcome: 'removed' })
  const rail = await ok('/api/public/rail', 'GET', null, out)
  assert.equal(rail.rail.length, 0)
  const m = (await ok('/api/club')).members.find((x) => x.name === 'cat')
  await ok(`/api/members/${m.id}/state`, 'POST', { state: 'paused' })
  await refused(403, '/api/public/me/' + c, 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('search_rail', {})).content[0].text.includes('example.test')) })
await h.screens([['Members', 'ann'], ['Settings', 'Webhooks'], ['Club', 'Swaps done']], { publicPages: ['/?rail', '/?me=' + a] })
await h.done()
