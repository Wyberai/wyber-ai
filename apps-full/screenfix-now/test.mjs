import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let P, token, batt
const prices = () => ok('/api/public/prices', 'GET', null, out)
const book = async (pid) => (await ok('/api/public/book', 'POST', { price: pid, name: 'N', email: 'n@example.test', phone: '1' }, out)).token
const view = (t) => ok('/api/public/repair/' + t, 'GET', null, out)
const bench = () => ok('/api/bench')
const byRef = async (ref) => (await bench()).repairs.find((r) => r.ref === ref)
const stock = async (pid) => (await bench()).prices.find((p) => p.id === pid).stock

await test('same day only with a part and before the cut-off', async () => {
  const list = (await prices()).repairs
  P = list.find((r) => r.model === 'Pixel 8' && r.fault === 'Cracked screen').id
  batt = list.find((r) => r.model === 'Pixel 8' && r.fault === 'Battery').id
  assert.equal(list.find((r) => r.id === P).today, true)
  assert.equal(list.find((r) => r.id === batt).stage, 'parts needed')
  time = new Date('2027-03-01T16:00:00')
  assert.equal((await prices()).repairs.find((r) => r.id === P).today, false)
  time = new Date('2027-03-01T10:00:00')
})
await test('parts are held per job and reach waiting jobs on delivery', async () => {
  token = await book(P)
  assert.equal(await stock(P), 2)
  const w = await book(batt)
  const r = await byRef('SF102')
  await ok(`/api/repairs/${r.id}/checkin`, 'POST', { condition: 'fine' })
  assert.equal((await view(w)).state, 'waiting for part')
  assert.equal((await ok(`/api/prices/${batt}/parts`, 'POST', { qty: 2 })).jobs, 1)
  assert.equal((await view(w)).state, 'on the bench')
  assert.equal(await stock(batt), 1)
})
await test('no fix no fee puts the part back', async () => {
  const r = await byRef('SF102')
  await refused(400, `/api/repairs/${r.id}/finish`, 'POST', { fixed: false })
  await ok(`/api/repairs/${r.id}/finish`, 'POST', { fixed: false, note: 'board damage' })
  assert.equal(await stock(batt), 2)
  await ok(`/api/repairs/${r.id}/collect`, 'POST', {})
  assert.equal((await byRef('SF102')).quoted, 0)
})
await test('warranty return is free, once, and expires', async () => {
  const r = await byRef('SF101')
  await refused(400, `/api/repairs/${r.id}/checkin`, 'POST', { condition: 'ok', imei: '12' })
  await ok(`/api/repairs/${r.id}/checkin`, 'POST', { condition: 'cracked', imei: '123456789012345' })
  await ok(`/api/repairs/${r.id}/finish`, 'POST', { fixed: true })
  await ok(`/api/repairs/${r.id}/collect`, 'POST', {})
  assert.equal((await bench()).takings, 13900)
  const made = await ok('/api/public/repair/' + token, 'POST', { action: 'warranty' }, out)
  assert.equal((await view(made.newToken)).price, 0)
  await refused(409, '/api/public/repair/' + token, 'POST', { action: 'warranty' }, out)
  time = new Date('2027-09-01T10:00:00')
  assert.equal((await view(token)).underWarranty, false)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('repair_price', { model: 'pixel' })).content[0].text.includes('Battery')) })
await h.screens([['Parts and prices', 'Spare parts'], ['Settings', 'Webhooks'], ['Bench', 'warranty return']], { publicPages: ['/?prices', '/?repair=' + token] })
await h.done()
