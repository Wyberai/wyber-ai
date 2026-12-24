import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = (name, extra) => ({ name, service: 'First consultation', adult: true, goal: 'g', health: 'none', phone: '1', email: name + '@example.test', ...extra })
const see = () => ok('/api/public/diary/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/diary/' + token, 'POST', b, out)
const act = (b) => ok(`/api/clients/${C}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/clients/${C}`, 'POST', b)
const plan = { what: 'plan', first: 'Breakfast before nine', second: 'Water at lunch' }

await test('adults only, one record each', async () => {
  await refused(400, '/api/public/clients', 'POST', body('x', { adult: false }), out)
  token = (await ok('/api/public/clients', 'POST', body('ann'), out)).token
  await refused(409, '/api/public/clients', 'POST', body('ann'), out)
})
await test('three days of diary before a plan', async () => {
  sam = await h.staff()
  C = (await ok('/api/practice')).clients[0].id
  await say({ what: 'meal', meal: 'Lunch', ate: 'soup', feel: 4 })
  await say({ what: 'meal', date: '2027-03-09', meal: 'Dinner', ate: 'pasta', feel: 3 })
  await refused(400, '/api/public/diary/' + token, 'POST', { what: 'meal', date: '2027-03-01', meal: 'Lunch', ate: 'x', feel: 3 }, out)
  await refused(400, '/api/public/diary/' + token, 'POST', { what: 'meal', meal: 'Lunch', ate: 'x', feel: 9 }, out)
  await no(409, plan)
  await say({ what: 'meal', date: '2027-03-08', meal: 'Lunch', ate: 'wrap', feel: 3 })
  await act(plan)
  await no(409, plan)
})
await test('daily ticks and the check in after two weeks', async () => {
  await say({ what: 'tick', first: true, second: false })
  await say({ what: 'tick', first: true, second: true })
  time = new Date('2027-03-11T20:00:00')
  await say({ what: 'tick', first: true })
  const p = (await see()).plan
  assert.deepEqual([p.days, p.firstCount, p.secondCount, p.due], [2, 2, 1, '2027-03-24'])
  await no(409, { what: 'checkin', outcome: 'o' })
  time = new Date('2027-03-24T10:00:00')
  await act({ what: 'checkin', outcome: 'Breakfast stuck; try water again' })
  assert.equal((await see()).past[0].outcome, 'Breakfast stuck; try water again')
  await act(plan)
})
await test('finishing closes the diary', async () => {
  await act({ what: 'finish' })
  await refused(409, '/api/public/diary/' + token, 'POST', { what: 'meal', meal: 'Lunch', ate: 'x', feel: 3 }, out)
  token = (await ok('/api/public/clients', 'POST', body('Zed'), out)).token
  C = (await ok('/api/practice')).clients.find((c) => c.name === 'Zed').id
  for (const d of ['2027-03-22', '2027-03-23', '2027-03-24']) await say({ what: 'meal', date: d, meal: 'Lunch', ate: 'salad', feel: 4 })
  await act(plan)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('practice_numbers', {})).content[0].text; assert.ok(t.includes('clients') && !t.includes('Zed')) })
await h.screens([['Admin', 'API keys'], ['Clients', 'Zed']], { start: '/?admin', publicPages: ['/?diary=' + token] })
await h.done()
