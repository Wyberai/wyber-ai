import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let pitch, token
const site = () => ok('/api/site')
const view = () => ok('/api/public/stay/' + token, 'GET', null, out)
const book = (arrive, leave, extra = {}, status) => { const body = { pitch, arrive, leave, people: 2, name: 'N', email: 'n@example.test', phone: '1', ...extra }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }

await test('weekends are two nights; no overlaps; dogs where allowed', async () => {
  pitch = (await ok('/api/public/site', 'GET', null, out)).pitches.find((p) => p.name === 'Stream Side').id
  await book('2027-03-05', '2027-03-06', {}, 409)
  await book('2027-03-09', '2027-03-10', { dog: true }, 409)
  await book('2027-03-09', '2027-03-10', { people: 3 }, 400)
  const r = await book('2027-03-04', '2027-03-07', { wood: 2 })
  token = r.token
  assert.equal(r.total, 2000 + 2600 + 2600 + 1800)
  await book('2027-03-06', '2027-03-08', {}, 409)
  await book('2027-03-07', '2027-03-08')
})
await test('an unpaid hold lapses', async () => {
  time = new Date('2027-03-02T11:00:00')
  assert.equal((await view()).state, 'lapsed')
  token = (await book('2027-03-04', '2027-03-07', { wood: 2 })).token
  await ok(`/api/stays/${(await site()).stays.find((s) => s.arrive === '2027-03-04').id}/state`, 'POST', { to: 'booked' })
  time = new Date('2027-03-04T15:00:00')
  assert.equal((await view()).state, 'booked')
})
await test('a fire ban tells guests and takes the wood off', async () => {
  const r = await ok('/api/bans', 'POST', { starts: '2027-03-05', ends: '2027-03-06', why: 'dry' })
  assert.equal(r.told, 1)
  const v = await view()
  assert.deepEqual([v.wood, v.total, v.ban.why], [0, 7200, 'dry'])
  await book('2027-03-12', '2027-03-14')
  await refused(409, '/api/public/book', 'POST', { pitch: (await site()).pitches.find((p) => p.name === 'Big Sky').id, arrive: '2027-03-05', leave: '2027-03-07', people: 2, wood: 1, name: 'N', email: 'n@example.test', phone: '1' }, out)
  await ok(`/api/stays/${(await site()).stays.find((s) => s.arrive === '2027-03-04').id}/state`, 'POST', { to: 'arrived' })
  assert.ok(!JSON.stringify(await ok('/api/public/site', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('arrivals', {})).content[0].text.includes('example.test')) })
await h.screens([['Pitches', 'Sleeps'], ['Settings', 'Webhooks'], ['Arrivals', 'Fire bans']], { publicPages: ['/?site', '/?stay=' + token] })
await h.done()
