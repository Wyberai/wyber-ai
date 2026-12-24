import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, quote } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, E, dishes
const out = { cookie: '' }
const body = (name, extra) => ({ name, occasion: 'Wedding feast', style: 'Staffed', heads: 80, veg: 10, date: '2027-04-10', place: 'Barn', phone: '1', email: 'w@example.test', ...extra })
const see = () => ok('/api/public/feast/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/feast/' + token, 'POST', b, out)
const no = (b) => refused(409, '/api/public/feast/' + token, 'POST', b, out)
const act = (b) => ok(`/api/events/${E}`, 'POST', b, { cookie: sam })
const pick = (...names) => ({ what: 'menu', dishes: names.map((n) => dishes.find((d) => d.name === n).id) })

await test('quote from heads and service, notice and capacity', async () => {
  assert.equal(quote('Staffed', 80), 274000)
  await refused(400, '/api/public/events', 'POST', body('x', { date: '2027-03-12' }), out)
  const r = await ok('/api/public/events', 'POST', body('Ann'), out)
  token = r.token
  dishes = (await see()).dishes
  assert.equal(r.total, 274000)
})
await test('menu keeps vegetarians fed, allergens shown', async () => {
  await no(pick('Slow lamb shoulder'))
  const v = await say(pick('Slow lamb shoulder', 'Squash and sage risotto', 'Rye chocolate torte'))
  assert.ok(v.menu.some((d) => d.allergens === 'milk'))
})
await test('twenty percent books it; the day fills', async () => {
  sam = await h.staff()
  E = (await ok('/api/pass')).events[0].id
  await refused(400, `/api/events/${E}`, 'POST', { what: 'payment', amount: 1000 })
  await act({ what: 'tasting', date: '2027-03-20' })
  await act({ what: 'payment', amount: 60000 })
  assert.equal((await see()).state, 'booked')
  await refused(409, `/api/events/${E}`, 'POST', { what: 'decline' })
  await ok('/api/public/events', 'POST', body('Small', { heads: 170, veg: 0 }), out)
  const big = (await ok('/api/pass')).events.find((e) => e.name === 'Small')
  await ok(`/api/events/${big.id}`, 'POST', { what: 'payment', amount: 200000 }, { cookie: sam })
  await refused(409, '/api/public/events', 'POST', body('More', { heads: 20, veg: 0 }), out)
})
await test('locked the final week, served when paid', async () => {
  time = new Date('2027-04-05T09:00:00')
  await no({ what: 'numbers', heads: 90 })
  assert.equal((await see()).locked, true)
  time = new Date('2027-04-10T20:00:00')
  await refused(409, `/api/events/${E}`, 'POST', { what: 'served' })
  await act({ what: 'payment', amount: 214000 })
  await act({ what: 'served' })
  token = (await ok('/api/public/events', 'POST', body('Zed', { date: '2027-05-10' }), out)).token
})
await test('new dishes need allergens checked', async () => {
  await refused(400, '/api/dishes', 'POST', { name: 'Seed cake', course: 'Sweet', allergens: 'sesame' })
  await ok('/api/dishes', 'POST', { name: 'Seed cake', course: 'Sweet', allergens: 'sesame', checked: true }, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('menu_and_allergens', {})).content[0].text; assert.ok(t.includes('Seed cake') && t.includes('sesame') && !t.includes('Ann')) })
await h.screens([['Dishes', 'Seed cake'], ['Admin', 'API keys'], ['Events', 'Zed']], { start: '/?admin', publicPages: ['/?feast=' + token] })
await h.done()
