import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let kayak, tent, first
const counter = () => ok('/api/counter')
const reserve = (kit, qty, start, finish, status) => { const body = { name: 'N', email: 'n@example.test', phone: '1', start, finish, items: [{ kit, qty }] }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }
const gear = (start, finish) => ok(`/api/public/gear?start=${start}&finish=${finish}`, 'GET', null, out)

await test('units are held by date, with a drying day', async () => {
  const k = (await counter()).kits
  kayak = k.find((x) => x.name === 'Kayak and paddle').id; tent = k.find((x) => x.name === 'Two person tent').id
  first = await reserve(kayak, 2, '2027-03-01', '2027-03-03')
  await reserve(kayak, 1, '2027-03-04', '2027-03-05', 409)
  await reserve(kayak, 1, '2027-03-05', '2027-03-06')
  await reserve(tent, 1, '2027-02-27', '2027-03-01', 400)
})
await test('a week costs six days', async () => {
  assert.equal((await gear('2027-03-10', '2027-03-16')).kits.find((k) => k.id === tent).price, 8400)
})
await test('late gear stays unavailable and is charged', async () => {
  const x = (await counter()).hires.find((y) => y.start === '2027-03-01')
  await ok(`/api/hires/${x.id}/out`, 'POST', {})
  time = new Date('2027-03-07T10:00:00')
  assert.equal((await gear('2027-03-08', '2027-03-08')).kits.find((k) => k.id === kayak).free, 0)
  await refused(400, `/api/hires/${x.id}/back`, 'POST', { damaged: ['TEN-1'] })
  const r = await ok(`/api/hires/${x.id}/back`, 'POST', { damaged: ['KYK-1'], note: 'Cracked paddle', charge: 2000 })
  assert.deepEqual([r.late, r.damage, r.refund], [12000, 2000, 16000])
})
await test('damaged units wait for repair', async () => {
  const u = (await counter()).units.find((y) => y.tag === 'KYK-1')
  assert.equal(u.state, 'repair')
  assert.equal((await gear('2027-03-20', '2027-03-20')).kits.find((k) => k.id === kayak).free, 1)
  await ok('/api/units/' + u.id, 'POST', { state: 'ready' })
  assert.equal((await gear('2027-03-20', '2027-03-20')).kits.find((k) => k.id === kayak).free, 2)
})
await test('the customer cancels only before the day', async () => {
  await refused(409, `/api/public/hire/${first.token}/cancel`, 'POST', {}, out)
  const t = await reserve(tent, 1, '2027-03-12', '2027-03-12')
  assert.equal((await ok(`/api/public/hire/${t.token}/cancel`, 'POST', {}, out)).state, 'cancelled')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('due_back', {})).content[0].text.includes(first.token)) })
await h.screens([['Gear', 'KYK-1'], ['Settings', 'Webhooks'], ['Counter', 'Going out']], { publicPages: ['/?gear', '/?hire=' + first.token] })
await h.done()
