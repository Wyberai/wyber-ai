import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let grove, a, b
const office = () => ok('/api/office')
const one = async () => (await office()).groves[0]
const give = (trees, status, extra = {}) => { const body = { grove, trees, name: 'N', email: 'n@example.test', ...extra }; return status ? refused(status, '/api/public/give', 'POST', body, out) : ok('/api/public/give', 'POST', body, out) }
const view = (t) => ok('/api/public/gift/' + t, 'GET', null, out)

await test('a grove cannot be oversold', async () => {
  await ok('/api/groves', 'POST', { name: 'G', place: 'p', lat: 1, lon: 2, species: 's', capacity: 100, price: 500, about: 'a' })
  grove = (await one()).id
  a = (await give(40, 0, { listed: true })).token
  b = (await give(60)).token
  await give(1, 409)
})
await test('trees are numbered when paid, and only paid ones planted', async () => {
  await refused(409, `/api/groves/${grove}/plant`, 'POST', { date: '2027-03-01', trees: 1 })
  const gifts = (await office()).gifts
  const [second, first] = gifts
  await ok(`/api/gifts/${first.id}/received`, 'POST', {})
  await ok(`/api/gifts/${second.id}/received`, 'POST', {})
  await refused(409, `/api/gifts/${second.id}/cancel`, 'POST', {})
  assert.deepEqual([(await view(a)).first, (await view(b)).first], [1, 41])
  await refused(400, `/api/groves/${grove}/plant`, 'POST', { date: '2027-04-01', trees: 1 })
  await ok(`/api/groves/${grove}/plant`, 'POST', { date: '2027-03-01', trees: 50 })
  assert.deepEqual([(await view(a)).planted, (await view(b)).planted], [true, false])
})
await test('survival is checked against what went in', async () => {
  await refused(409, `/api/groves/${grove}/survey`, 'POST', { checked: 51, alive: 1 })
  await refused(400, `/api/groves/${grove}/survey`, 'POST', { checked: 10, alive: 11 })
  await ok(`/api/groves/${grove}/survey`, 'POST', { checked: 40, alive: 36 })
  assert.equal((await one()).survival.percent, 90)
  const pub = await ok('/api/public/groves', 'GET', null, out)
  assert.ok(!JSON.stringify(pub).includes('example.test') && !('raised' in pub.totals))
  assert.equal(pub.supporters.length, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('grove_progress', {})).content[0].text.includes('example.test')) })
await h.screens([['Groves', 'Survival check'], ['Settings', 'Webhooks'], ['Gifts', 'Trees funded']], { publicPages: ['/?groves', '/?gift=' + a] })
await h.done()
