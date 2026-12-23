import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const bread = () => ok('/api/public/bread', 'GET', null, out)
const bakery = () => ok('/api/bakery')
let rye, loaf, first
const reserve = (bake, qty, who = 'n', status) => { const body = { bake, qty, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }

await test('the next open day moves on after the cut-off', async () => {
  assert.equal((await bread()).date, '2027-03-02')
  time = new Date('2027-03-01T21:00:00')
  assert.equal((await bread()).date, '2027-03-03')
  time = new Date('2027-03-01T10:00:00')
})
await test('only the batch can be reserved, within the personal limit', async () => {
  const all = (await bakery()).tomorrow
  rye = all.find((b) => b.name === 'Seeded rye').id; loaf = all.find((b) => b.name === 'Country sourdough').id
  await reserve(rye, 1, 'n', 409) // not baked on Tuesdays
  first = await reserve(loaf, 3)
  await reserve(loaf, 2, 'n', 409)
  await reserve(loaf, 5, 'm', 400)
  await ok('/api/plan', 'POST', { date: '2027-03-02', bake: loaf, qty: 4 })
  await reserve(loaf, 2, 'm', 409)
  await refused(409, '/api/plan', 'POST', { date: '2027-03-02', bake: loaf, qty: 2 })
})
await test('collected on the day, counter sales never eat reservations', async () => {
  const hold = (await bakery()).holds[0]
  await refused(409, `/api/holds/${hold.id}/collected`, 'POST', {})
  time = new Date('2027-03-02T09:00:00')
  await refused(409, `/api/public/hold/${first.token}/cancel`, 'POST', {}, out)
  await refused(409, `/api/bakes/${loaf}/count`, 'POST', { walkin: 2 })
  await ok(`/api/bakes/${loaf}/count`, 'POST', { walkin: 1 })
  await ok(`/api/holds/${hold.id}/collected`, 'POST', {})
})
await test('the batch suggestion learns from what sold', async () => {
  await ok(`/api/bakes/${loaf}/count`, 'POST', { wasted: 0 })
  time = new Date('2027-03-08T10:00:00')
  assert.equal((await bakery()).tomorrow.find((b) => b.id === loaf).suggest, 5)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('bake_sheet', {})).content[0].text.includes(first.token)) })
await h.screens([['Next bake', 'Country sourdough'], ['Settings', 'Webhooks'], ['Counter', 'On the shelf']], { publicPages: ['/?bread', '/?hold=' + first.token] })
await h.done()
