import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let t, a, b, token, g
const get = () => ok('/api/trips/' + t)
const c = async (i) => (await get()).clients.find((x) => x.id === i)

await test('places and minimum', async () => {
  const base = { name: 'T', start: '2027-04-01', days: 5, places: 2, minimum: 2, price: 1000, deposit: 200, permits: 'Visa', kit: 'Boots' }
  await refused(400, '/api/trips', 'POST', { ...base, minimum: 3 })
  t = (await ok('/api/trips', 'POST', base)).id
  a = (await ok(`/api/trips/${t}/clients`, 'POST', { name: 'A', email: 'a@example.test' })).id
  await ok(`/api/public/trips/${t}/book`, 'POST', { name: 'B', email: 'b@example.test' }, out)
  b = (await get()).clients[1].id; token = (await get()).clients[1].token
  await refused(409, `/api/public/trips/${t}/book`, 'POST', { name: 'C', email: 'c@example.test' }, out)
})
await test('deposits confirm; enough of them guarantee it', async () => {
  await refused(403, `/api/clients/${a}/pay`, 'POST', { amount: 200 }, as)
  await ok(`/api/clients/${a}/pay`, 'POST', { amount: 200 })
  assert.equal((await get()).stage, 'selling')
  await ok(`/api/clients/${b}/pay`, 'POST', { amount: 200 })
  assert.equal((await get()).stage, 'guaranteed')
  await refused(409, `/api/clients/${b}/pay`, 'POST', { amount: 900 })
})
await test('readiness counts waiver, contact, money and permit dates', async () => {
  await ok('/api/public/me/' + token, 'POST', { contact: 'Mum 1', signature: 'B Person' }, out)
  await refused(409, '/api/public/me/' + token, 'POST', { contact: 'x', signature: 'again' }, out)
  await ok(`/api/clients/${b}/permit`, 'POST', { name: 'Visa', ref: 'V1', expires: '2027-04-02' })
  assert.deepEqual((await c(b)).missing, ['balance unpaid', 'Visa expires too soon'])
  await ok(`/api/clients/${b}/permit`, 'POST', { name: 'Visa', ref: 'V1', expires: '2028-01-01' })
  await ok(`/api/clients/${b}/pay`, 'POST', { amount: 800 })
  assert.deepEqual((await c(b)).missing, [])
})
await test('kit is limited and must come back', async () => {
  await ok('/api/gear', 'POST', { name: 'Axe', owned: 1 })
  g = (await get()).gear[0].id
  await ok(`/api/clients/${a}/kit`, 'POST', { gearId: g })
  await refused(409, `/api/clients/${b}/kit`, 'POST', { gearId: g })
  await refused(409, `/api/clients/${a}/cancel`, 'POST', {})
  time = new Date('2027-04-05T18:00:00')
  await refused(409, `/api/trips/${t}/stage`, 'POST', { stage: 'returned' })
  await ok(`/api/kit/${(await c(a)).kit[0].id}/back`, 'POST', { condition: 'good' })
  await ok(`/api/trips/${t}/stage`, 'POST', { stage: 'returned' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('readiness', { tripId: t })).content[0].text.includes('@')) })
time = new Date('2027-03-01T09:00:00')
await h.screens([['Kit store', 'Axe'], ['Settings', 'Webhooks'], ['Trips', 'T']], { publicPages: ['/?trips', '/?me=' + token] })
await h.done()
