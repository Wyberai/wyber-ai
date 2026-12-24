import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-07-05T15:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let tray, token
const pay = () => ok('/api/pay?start=2027-07-01&end=2027-07-05')

await test('trays are priced at the rate on the day', async () => {
  assert.equal((await ok('/api/pickers', 'POST', { name: 'P' }, as)).no, 101)
  await refused(404, '/api/tallies', 'POST', { picker: 999, crop: 'apples', grams: 100 }, as)
  await ok('/api/tallies', 'POST', { picker: 101, crop: 'strawberries', grams: 10000 }, as)
  await ok('/api/crops', 'POST', { name: 'Strawberries', rate: 200 })
  tray = (await ok('/api/tallies', 'POST', { picker: 101, crop: 'strawberries', grams: 5000 }, as)).id
  assert.equal((await pay()).preview[0].piece, 1950)
})
await test('hours are required and the minimum is topped up', async () => {
  await refused(409, '/api/pay', 'POST', { start: '2027-07-01', end: '2027-07-05' })
  await ok('/api/hours', 'POST', { picker: 101, date: '2027-07-05', hours: 2 }, as)
  const s = (await pay()).preview[0]
  assert.equal(s.topUp, 450); assert.equal(s.total, 2400)
})
await test('rejected trays are not paid', async () => {
  await ok(`/api/tallies/${tray}/reject`, 'POST', { reason: 'Bruised' }, as)
  assert.equal((await pay()).preview[0].piece, 950)
  await refused(409, `/api/tallies/${tray}/reject`, 'POST', { reason: 'x' }, as)
})
await test('approval locks the days', async () => {
  await refused(403, '/api/pay', 'GET', null, as)
  await ok('/api/pay', 'POST', { start: '2027-07-01', end: '2027-07-05' })
  await refused(409, '/api/tallies', 'POST', { picker: 101, crop: 'apples', grams: 100 }, as)
  await refused(409, '/api/hours', 'POST', { picker: 101, date: '2027-07-05', hours: 9 }, as)
  await refused(409, '/api/pay', 'POST', { start: '2027-07-05', end: '2027-07-05' })
  token = (await ok('/api/pickers'))[0].token
  const me = await ok('/api/public/me/' + token, 'GET', null, out)
  assert.equal(me.slips[0].slip.total, 2400)
  const [p] = (await pay()).periods
  await ok(`/api/pay/${p.id}/paid`, 'POST', {})
  await refused(409, `/api/pay/${p.id}/paid`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('approved_periods', {})).content[0].text.includes(token)) })
await h.screens([['Hours', 'No'], ['Pickers', 'Their page'], ['Pay', 'Approved'], ['Settings', 'Webhooks'], ['Weigh station', 'Record tray']], { publicPages: ['/?me=' + token] })
await h.done()
