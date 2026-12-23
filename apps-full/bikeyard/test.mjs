import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, STAND } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let bike, token
const yard = () => ok('/api/yard')
const shop = () => ok('/api/public/bikes', 'GET', null, out)
const data = (frame) => ({ frame, make: 'M', kind: 'road', size: 'M', colour: 'red', fits: 'all', seller: 'S', seller_id: 'seen', cost: 5000, price: 15000 })
const ride = (email, hour, status) => { const body = { bike, date: '2027-03-02', hour, name: 'N', email }; return status ? refused(status, '/api/public/ride', 'POST', body, out) : ok('/api/public/ride', 'POST', body, out) }

await test('stolen frames are refused however they are typed', async () => {
  await ok('/api/stolen', 'POST', { frame: 'ab-12 34', note: 'police list' })
  await refused(409, '/api/bikes', 'POST', data('AB1234'))
  await ok('/api/bikes', 'POST', data('zz 900-1'))
  await refused(409, '/api/bikes', 'POST', data('ZZ9001'))
  bike = (await yard()).bikes[0].id
})
await test('not sold or ridden until every check is done', async () => {
  await ok(`/api/bikes/${bike}/stand`, 'POST', { done: STAND.slice(1) })
  await ride('a@example.test', 10, 409)
  await refused(409, `/api/bikes/${bike}/sell`, 'POST', { name: 'B', email: 'b@example.test' })
  await ok(`/api/bikes/${bike}/stand`, 'POST', { done: STAND })
  assert.equal((await shop()).bikes[0].stage, 'ready')
  assert.ok(!('cost' in (await shop()).bikes[0]) && !('seller' in (await shop()).bikes[0]))
})
await test('one rider a time, one booking each', async () => {
  await ride('a@example.test', 10)
  await ride('b@example.test', 10, 409)
  await ride('a@example.test', 11, 409)
})
await test('a sale cancels rides and carries a free service', async () => {
  await ok(`/api/bikes/${bike}/sell`, 'POST', { name: 'B', email: 'b@example.test' })
  const y = await yard()
  assert.equal(y.rides.length, 0)
  assert.equal(y.sales[0].service_by, '2027-05-30')
  token = (await ok('/api/outbox')).map((m) => JSON.stringify(m).match(/\?mine=([\w-]+)/)?.[1]).filter(Boolean)[0]
  await ok(`/api/sales/${y.sales[0].id}/serviced`, 'POST', {})
  const r = await ok('/api/stolen', 'POST', { frame: 'ZZ9001', note: 'late report' })
  assert.equal(r.sold, true)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('workshop', {})).content[0].text.includes('example.test')) })
await h.screens([['Sales', 'Stolen list'], ['Settings', 'Webhooks'], ['Stand', 'Buy a bike in']], { publicPages: ['/?bikes', '/?mine=' + token] })
await h.done()
