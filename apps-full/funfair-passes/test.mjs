import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-06-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let kinds, rides, token, codes, later
const page = (d = '2027-06-01') => ok('/api/public/passes?date=' + d, 'GET', null, out)
const buy = (passes, date = '2027-06-01', status) => { const body = { name: 'N', email: 'n@example.test', date, passes }; return status ? refused(status, '/api/public/buy', 'POST', body, out) : ok('/api/public/buy', 'POST', body, out) }
const view = (t) => ok('/api/public/order/' + t, 'GET', null, out)
const enter = (code, status) => (status ? refused(status, '/api/gate/enter', 'POST', { code }) : ok('/api/gate/enter', 'POST', { code }))
const ride = (code, r, height, status) => (status ? refused(status, '/api/gate/ride', 'POST', { code, ride: r, height }) : ok('/api/gate/ride', 'POST', { code, ride: r, height }))

await test('daily caps and past days', async () => {
  await ok('/api/kinds', 'POST', { name: 'Tiny', price: 100, credits: 3, per_day: 2 })
  const p = await page()
  kinds = Object.fromEntries(p.kinds.map((k) => [k.name, k.id]))
  rides = Object.fromEntries((await ok('/api/gate')).rides.map((r) => [r.name, r.id]))
  await buy({ [kinds.Tiny]: 3 }, '2027-06-01', 409)
  token = (await buy({ [kinds.Tiny]: 2 })).token
  await buy({ [kinds.Tiny]: 1 }, '2027-06-01', 409)
  await buy({ [kinds.Tiny]: 1 }, '2027-05-31', 400)
  codes = (await view(token)).passes.map((x) => x.code)
})
await test('forged and unpaid codes do not get in; a pass admits once', async () => {
  await enter('AAAAAAAA-AAAAAA', 404)
  await enter(codes[0], 402)
  const o = (await ok('/api/gate')).orders[0]
  await ok(`/api/orders/${o.id}/paid`, 'POST', {})
  await ride(codes[0], rides.Carousel, 0, 409)
  await enter(codes[0].toLowerCase())
  await enter(codes[0], 409)
})
await test('credits, height and closed rides', async () => {
  await ride(codes[0], rides.Waltzer, 100, 409)
  const t = await ride(codes[0], rides.Waltzer, 120)
  assert.equal(t.left, 1)
  await ride(codes[0], rides.Waltzer, 120, 402)
  await ok(`/api/taps/${t.tap}/undo`, 'POST', {})
  await ok(`/api/rides/${rides.Carousel}/closed`, 'POST', { closed: true })
  await ride(codes[0], rides.Carousel, 0, 409)
})
await test('refunds only for unused passes ahead of the day', async () => {
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
  later = (await buy({ [kinds.Tiny]: 2 }, '2027-06-05')).token
  const c = (await view(later)).passes[0].code
  await enter(c, 409)
  await ok(`/api/public/order/${later}/cancel`, 'POST', {}, out)
  assert.equal((await page('2027-06-05')).kinds.find((k) => k.name === 'Tiny').left, 2)
  time = new Date('2027-06-05T10:00:00')
  await enter(c, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('today', {})).content[0].text.includes('example.test')) })
await h.screens([['Window', 'Rode today'], ['Passes', 'Ride credits'], ['Gate', 'Inside']], { publicPages: ['/?passes', '/?order=' + token] })
await h.done()
