import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T05:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let slot, token, job
const shop = (date = '2027-03-01') => ok('/api/shop?date=' + date)
const book = (extra, status) => { const body = { round: slot.round, date: slot.date, bags: 1, house: '1', street: 'A St', name: 'N', email: 'n@example.test', phone: '1', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const step = (to, extra, status) => (status ? refused(status, `/api/jobs/${job}/advance`, 'POST', { to, ...extra }) : ok(`/api/jobs/${job}/advance`, 'POST', { to, ...extra }))
const bag = () => ok('/api/public/bag/' + token, 'GET', null, out)

await test('rounds have a bag limit and no Sundays', async () => {
  const d = await ok('/api/public/book', 'GET', null, out)
  assert.ok(!d.slots.some((s) => s.date === '2027-03-07'))
  slot = d.slots.find((s) => s.name === 'Lunch')
  token = (await book({ house: '12' })).token
  await book({ bags: 5 }); await book({ bags: 3 })
  await book({ bags: 1, house: '2' })
  await book({ bags: 1 }, 409)
})
await test('the route runs in street order', async () => {
  const r = (await shop()).route
  assert.deepEqual(r.map((x) => x.house), ['1', '1', '2', '12'])
  job = r.find((x) => x.house === '12').id
})
await test('stages go in order and the count must match', async () => {
  await step('ready', {}, 409)
  await step('collected')
  const kg = (await shop()).prices.find((p) => p.unit === 'kg').id
  await step('washing', { pieces: 12, lines: {} }, 400)
  await step('washing', { pieces: 12, lines: { [kg]: 2 } })
  assert.equal((await bag()).total, 1200)
  await step('ready', { pieces: 11 }, 409)
  await step('ready', { pieces: 12 })
  assert.equal((await shop('2027-03-03')).route.find((x) => x.id === job).what, 'deliver')
  await step('delivered')
  await ok(`/api/jobs/${job}/paid`, 'POST', {})
  assert.equal((await bag()).paid, true)
  await refused(409, `/api/public/bag/${token}/cancel`, 'POST', {}, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('driver_route', { date: '2027-03-01' })).content[0].text.includes(token)) })
await h.screens([['Route', 'A St'], ['Settings', 'Webhooks'], ['Shop floor', 'To be paid']], { publicPages: ['/?book', '/?bag=' + token] })
await h.done()
