import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, E
const out = { cookie: '' }
const body = (name, extra) => ({ name, occasion: 'Summer fete', date: '2027-06-12', guests: 80, budget: 100000, venue: 'Green', phone: '1', email: 'x@example.test', ...extra })
const ask = async (name, extra) => (await ok('/api/public/events', 'POST', body(name, extra), out)).token
const office = () => ok('/api/office')
const one = async (name) => (await office()).events.find((e) => e.name === name)
const act = (eid, b) => ok(`/api/events/${eid}`, 'POST', b, { cookie: sam })
const no = (eid, b) => refused(409, `/api/events/${eid}`, 'POST', b)
const see = () => ok('/api/public/party/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/party/' + token, 'POST', b, out)

await test('two weeks notice and a costed plan', async () => {
  await refused(400, '/api/public/events', 'POST', body('x', { date: '2027-03-15' }), out)
  token = await ask('Ann')
  sam = await h.staff()
  E = (await one('Ann')).id
  await no(E, { what: 'send' })
  await no(E, { what: 'payment', amount: 100 })
  await act(E, { what: 'line', label: 'Tent', cost: 100000, supplier: 'Secret Hire' })
  assert.equal((await see()).lines.length, 0)
  await act(E, { what: 'send' })
  const v = await see()
  assert.deepEqual([v.fee, v.total, v.lines[0].supplier], [15000, 115000, undefined])
})
await test('two planners, two parties a day', async () => {
  await say({ what: 'agree' })
  const agree = {}
  for (const n of ['Bo', 'Cy']) {
    const t = await ask(n)
    const e = (await one(n)).id
    await act(e, { what: 'line', label: 'L', cost: 1000, supplier: 's' })
    await act(e, { what: 'send' })
    agree[n] = '/api/public/party/' + t
  }
  await ok(agree.Bo, 'POST', { what: 'agree' }, out)
  await refused(409, agree.Cy, 'POST', { what: 'agree' }, out)
  await refused(409, '/api/public/events', 'POST', body('Di'), out)
  await no(E, { what: 'line', label: 'x', cost: 1, supplier: 's' })
})
await test('checklist counts back, balance before done', async () => {
  const e = await one('Ann')
  assert.deepEqual([e.tasks.length, e.tasks[0].due], [6, '2027-05-01'])
  await act(E, { what: 'confirm', line: e.lines[0].id })
  await act(E, { what: 'task', task: e.tasks[0].id })
  await act(E, { what: 'run', time: '14:00', entry: 'Gates open' })
  await refused(400, `/api/events/${E}`, 'POST', { what: 'run', time: '25:00', entry: 'x' })
  assert.equal((await see()).run[0].what, 'Gates open')
  await say({ what: 'guests', guests: 90 })
  await no(E, { what: 'complete' })
  time = new Date('2027-06-12T09:00:00')
  await refused(409, '/api/public/party/' + token, 'POST', { what: 'guests', guests: 95 }, out)
  await no(E, { what: 'complete' })
  await act(E, { what: 'payment', amount: 115000 })
  await act(E, { what: 'complete' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('date_free', { date: '2027-09-01' })).content[0].text; assert.ok(t.includes('true')) })
await h.screens([['To do', 'Confirm suppliers'], ['Admin', 'API keys'], ['Events', 'Bo']], { start: '/?admin', publicPages: ['/?party=' + token] })
await h.done()
