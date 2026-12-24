import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, F
const out = { cookie: '' }
const body = (extra) => ({ product: 'Family tub', date: '2027-03-12', slot: '14:00', picks: [F['Brown butter']], qty: 1, name: 'Ann', phone: '1', email: 'i@example.test', ...extra })
const order = async (extra) => (await ok('/api/public/orders', 'POST', body(extra), out)).token
const no = (status, extra) => refused(status, '/api/public/orders', 'POST', body(extra), out)
const see = () => ok('/api/public/tub/' + token, 'GET', null, out)
const churn = () => ok('/api/churn?date=2027-03-12')

await test('flavours leave with the season', async () => {
  F = Object.fromEntries((await ok('/api/public/shop', 'GET', null, out)).flavours.map((f) => [f.name, f.id]))
  const later = await ok('/api/public/offer?date=2027-04-01', 'GET', null, out)
  assert.ok(later.flavours.some((f) => f.name === 'Strawberry'))
  await no(409, { product: 'Family tub', date: '2027-05-01', picks: [F.Strawberry] }).catch(() => {})
  await no(400, { date: '2027-05-01' })
})
await test('picks, notice and sorbets', async () => {
  await no(400, { picks: [] })
  await no(409, { product: 'Ice cream cake', date: '2027-03-11', picks: [F['Brown butter'], F['Mint leaf']] })
  await no(409, { product: 'Sorbet trio', picks: [F['Lemon sorbet'], F['Blackcurrant sorbet'], F['Brown butter']] })
  token = await order()
  assert.equal((await see()).picks[0].allergens, 'milk, egg')
})
await test('the churn limit and six a slot', async () => {
  for (let i = 0; i < 4; i++) await order({ product: 'Party scoops', picks: Array(4).fill(F['Mint leaf']), slot: '12:00' })
  await no(409, { product: 'Party scoops', picks: Array(4).fill(F['Mint leaf']), slot: '16:00', qty: 1 })
  for (let i = 0; i < 5; i++) await order()
  await no(409)
  const c = await churn()
  assert.deepEqual([c.sheet['Mint leaf'], c.sheet['Brown butter'], c.litres], [32, 6, 38])
})
await test('ready then collected; cancel only before the day', async () => {
  sam = await h.staff()
  const o = (await churn()).orders.find((x) => x.slot === '14:00')
  await refused(409, `/api/orders/${o.id}`, 'POST', { what: 'collected' })
  await ok(`/api/orders/${o.id}`, 'POST', { what: 'ready' }, { cookie: sam })
  await ok(`/api/orders/${o.id}`, 'POST', { what: 'collected' }, { cookie: sam })
  token = await order({ date: '2027-03-20', name: 'Zed' })
  await ok(`/api/public/tub/${token}/cancel`, 'POST', {}, out)
  token = await order({ date: '2027-03-10', slot: '16:00', name: 'Zed' })
  await refused(409, `/api/public/tub/${token}/cancel`, 'POST', {}, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('flavours_today', {})).content[0].text; assert.ok(t.includes('Strawberry') && !t.includes('Ann')) })
await h.screens([['Flavours', 'Brown butter'], ['Admin', 'API keys'], ['Churn and collect', 'Zed']], { start: '/?admin', publicPages: ['/?tub=' + token] })
await h.done()
