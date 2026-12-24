import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, area } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, A, B
const out = { cookie: '' }
const ask = async (name, postcode) => (await ok('/api/public/customers', 'POST', { name, address: name + ' Road', postcode, property: 'Detached', weeks: 4, look: 'l', phone: '1', email: `${name}@example.test` }, out)).token
const see = (t = token) => ok('/api/public/round/' + t, 'GET', null, out)
const say = (t, b) => ok('/api/public/round/' + t, 'POST', b, out)
const van = () => ok('/api/van')
const act = (cid, b) => ok(`/api/customers/${cid}`, 'POST', b, { cookie: sam })
const no = (cid, b) => refused(409, `/api/customers/${cid}`, 'POST', b)

await test('areas share a round day', async () => {
  assert.equal(area('ls6 2ab'), 'LS6')
  token = await ask('ada', 'LS6 2AB')
  const other = await ask('ben', 'LS6 4ZZ')
  await refused(409, '/api/public/round/' + token, 'POST', { what: 'join' }, out)
  sam = await h.staff()
  const c = (await van()).customers
  A = c.find((x) => x.name === 'ada').id; B = c.find((x) => x.name === 'ben').id
  await act(A, { what: 'price', price: 2600 })
  await act(B, { what: 'price', price: 2400 })
  assert.equal((await say(token, { what: 'join' })).due, '2027-03-12')
  time = new Date('2027-03-11T09:00:00')
  assert.equal((await say(other, { what: 'join' })).due, '2027-03-12')
  assert.equal((await ok('/api/van/remind', 'POST', {}, { cookie: sam })).sent, 2)
})
await test('rain moves the day, paid only after', async () => {
  await no(A, { what: 'clean' })
  time = new Date('2027-03-13T09:00:00')
  const r = await ok('/api/van/rain', 'POST', {}, { cookie: sam })
  assert.deepEqual([r.moved, r.to], [2, '2027-03-15'])
  time = new Date('2027-03-15T09:00:00')
  await no(A, { what: 'paid' })
  await act(A, { what: 'clean', result: 'done' })
  await refused(400, `/api/customers/${B}`, 'POST', { what: 'clean', result: 'missed', note: '' })
  await act(B, { what: 'clean', result: 'missed', note: 'gate locked' })
  const v = await see()
  assert.deepEqual([v.owing, v.due], [2600, '2027-04-12'])
  assert.equal((await van()).customers.find((x) => x.id === B).owing, 0)
  await act(A, { what: 'paid' })
})
await test('skip, change and leave', async () => {
  assert.equal((await say(token, { what: 'skip' })).due, '2027-05-10')
  await refused(400, '/api/public/round/' + token, 'POST', { what: 'often', weeks: 3 }, out)
  await say(token, { what: 'often', weeks: 8 })
  await say(token, { what: 'access', access: 'Gate 1234' })
  token = await ask('zed', 'LS7 1AA')
  await say(await ask('gone', 'LS7 1AB'), { what: 'access', access: 'x' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('round_by_day', {})).content[0].text; assert.ok(t.includes('LS6') && !t.includes('ada')) })
await h.screens([['Customers', 'zed'], ['Admin', 'API keys'], ['Today', 'Rain day']], { start: '/?admin', publicPages: ['/?round=' + token] })
await h.done()
