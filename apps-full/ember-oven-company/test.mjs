import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, suggest, warnings } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = (name, extra) => ({ name, model: 'Brick build', pizzas: 3, width: 200, clear: 120, surface: 'Concrete slab', postcode: 'AB1', phone: '1', email: 'o@example.test', ...extra })
const act = (b) => ok(`/api/projects/${P}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/projects/${P}`, 'POST', b)
const see = () => ok('/api/public/oven/' + token, 'GET', null, out)

await test('only ovens that fit are offered', async () => {
  assert.deepEqual(suggest(3, 150, false), ['Garden kit'])
  assert.deepEqual(suggest(4, 210, false), ['Brick build'])
  assert.deepEqual(suggest(4, 210, true), ['Brick build', 'Mobile trailer'])
  assert.equal(warnings('Timber deck', 40).length, 2)
  await refused(409, '/api/public/projects', 'POST', body('x', { width: 120 }), out)
  token = (await ok('/api/public/projects', 'POST', body('Ann'), out)).token
})
await test('advice, then thirty percent orders it', async () => {
  sam = await h.staff()
  P = (await ok('/api/yard')).projects[0].id
  await no({ what: 'payment', amount: 100 })
  await act({ what: 'advise', advice: 'Slab is fine', price: 450000 })
  await act({ what: 'payment', amount: 100000 })
  assert.equal((await see()).state, 'advised')
  await no({ what: 'date', date: '2027-04-01' })
  await act({ what: 'payment', amount: 35000 })
  assert.equal((await see()).state, 'ordered')
  await act({ what: 'date', date: '2027-04-01' })
})
await test('paid in full and cured before the lesson', async () => {
  await no({ what: 'done', lesson: '2027-04-20' })
  time = new Date('2027-04-01T17:00:00')
  await no({ what: 'done', lesson: '2027-04-20' })
  await act({ what: 'payment', amount: 315000 })
  await no({ what: 'done', lesson: '2027-04-03' })
  await act({ what: 'done', lesson: '2027-04-10' })
  const v = await see()
  assert.deepEqual([v.state, v.cure.length], ['done', 7])
  await no({ what: 'drop' })
  token = (await ok('/api/public/projects', 'POST', body('Zed'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('size_an_oven', { pizzas: 1, width: 90 })).content[0].text; assert.ok(t.includes('Countertop') && !t.includes('Ann')) })
await h.screens([['Diary', 'Lesson, Ann'], ['Admin', 'API keys'], ['Ovens', 'Zed']], { start: '/?admin', publicPages: ['/?oven=' + token] })
await h.done()
