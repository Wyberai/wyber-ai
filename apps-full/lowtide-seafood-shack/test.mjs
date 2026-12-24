import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-06-10T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token
const out = { cookie: '' }
const body = (items, slot = '12:30') => ({ name: 'Ann', phone: '1', slot, items })
const order = (items, slot) => ok('/api/public/orders', 'POST', body(items, slot), out)
const no = (status, items, slot) => refused(status, '/api/public/orders', 'POST', body(items, slot), out)
const board = () => ok('/api/public/board', 'GET', null, out)
const hatch = () => ok('/api/hatch')
const see = () => ok('/api/public/ticket/' + token, 'GET', null, out)

await test('nothing sells until it is chalked up', async () => {
  await no(409, { 'Crab roll': 1 })
  sam = await h.staff()
  for (const [dish, portions] of [['Crab roll', 3], ['Chips', 40]]) await ok('/api/board', 'POST', { dish, portions, boat: 'Kittiwake' }, { cookie: sam })
  const r = await order({ 'Crab roll': 2, Chips: 1 })
  token = r.token
  assert.equal(r.number, 1)
  await no(409, { 'Crab roll': 2 })
  assert.equal((await board()).dishes.find((d) => d.name === 'Crab roll').left, 1)
})
await test('eight orders a quarter hour, times move with the clock', async () => {
  assert.equal((await board()).slots[0], '12:00')
  for (let i = 0; i < 8; i++) await order({ Chips: 1 }, '13:00')
  await no(409, { Chips: 1 }, '13:00')
  time = new Date('2027-06-10T12:10:00')
  assert.equal((await board()).slots[0], '12:30')
  await no(409, { Chips: 1 }, '12:00')
})
await test('the ticket moves along the hatch', async () => {
  assert.equal((await see()).ahead, 0)
  const t = (await hatch()).tickets.find((x) => x.number === 1)
  await refused(409, `/api/tickets/${t.id}`, 'POST', { state: 'ready' })
  for (const state of ['cooking', 'ready', 'collected']) await ok(`/api/tickets/${t.id}`, 'POST', { state }, { cookie: sam })
  assert.equal((await see()).state, 'collected')
  assert.equal((await hatch()).taken, 2300)
  await refused(409, `/api/public/ticket/${token}/cancel`, 'POST', {}, out)
})
await test('cancelled portions go back; hatch can shut', async () => {
  token = (await order({ 'Crab roll': 1 })).token
  await ok(`/api/public/ticket/${token}/cancel`, 'POST', {}, out)
  assert.equal((await board()).dishes.find((d) => d.name === 'Crab roll').left, 1)
  await ok('/api/open', 'POST', { open: false }, { cookie: sam })
  await no(409, { Chips: 1 })
  await ok('/api/open', 'POST', { open: true }, { cookie: sam })
  token = (await ok('/api/public/orders', 'POST', { ...body({ Chips: 2 }, '15:00'), name: 'Zed' }, out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('todays_catch', {})).content[0].text; assert.ok(t.includes('Crab roll') && !t.includes('Ann')) })
await h.screens([['Catch', 'Samphire'], ['Admin', 'API keys'], ['Hatch', 'Zed']], { start: '/?admin', publicPages: ['/?ticket=' + token] })
await h.done()
