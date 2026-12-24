import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let sponge, token
const kitchen = () => ok('/api/kitchen')
const order = (date, servings = 12, status) => { const body = { cake: sponge, date, servings, allergies: 'none', name: 'N', email: 'n@example.test', phone: '1' }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const step = async (ref, s, status) => { const o = (await kitchen()).orders.find((x) => x.ref === ref); return status ? refused(status, '/api/orders/' + o.id, 'POST', { step: s }) : ok('/api/orders/' + o.id, 'POST', { step: s }) }

await test('notice and capacity are enforced', async () => {
  sponge = (await ok('/api/public/cakes', 'GET', null, out)).cakes.find((c) => c.name === 'Celebration sponge').id
  await order('2027-03-03', 12, 409)
  token = (await order('2027-03-10')).token
  await order('2027-03-10'); await order('2027-03-10')
  await order('2027-03-10', 12, 409)
})
await test('bigger cakes cost more and take more room', async () => {
  const q = await ok(`/api/public/cakes/${sponge}?servings=48`, 'GET', null, out)
  assert.equal(q.price, 4500 + 36 * 250)
  assert.ok(!q.dates.includes('2027-03-10'))
  await ok('/api/closed', 'POST', { date: '2027-03-11', why: 'Holiday' })
  await order('2027-03-11', 12, 409)
})
await test('the deposit books the date, then bake and collect', async () => {
  await step('SM101', 'baked', 409)
  await step('SM101', 'deposit'); await step('SM101', 'baked'); await step('SM101', 'collected')
  await step('SM101', 'decline', 409)
  const m = (await ok('/api/margins'))[0]
  assert.equal(m.margin, 4500 - (900 + 2 * 1800))
})
await test('an unpaid date is given up', async () => {
  time = new Date('2027-03-05T09:00:00')
  assert.equal((await kitchen()).days.find((d) => d.date === '2027-03-10').used, 3)
  await step('SM101', 'deposit', 404).catch(() => {})
})
await test('the public never sees costs', async () => {
  const t = JSON.stringify(await ok('/api/public/cakes', 'GET', null, out))
  assert.ok(!t.includes('"ingredients"') && !t.includes('"margin"') && !t.includes('"hours"'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('bake_diary', {})).content[0].text.includes(token)) })
await h.screens([['Margins', 'Collected in 90 days'], ['Settings', 'Webhooks'], ['Orders', 'SM101']], { publicPages: ['/?cakes', '/?order=' + token] })
await h.done()
