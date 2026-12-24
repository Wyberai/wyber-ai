import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token
const out = { cookie: '' }
const body = (name, extra) => ({ name, covers: 2, date: '2027-03-12', sitting: 'Lunch', email: name + '@example.test', phone: '1', ...extra })
const book = (name, extra) => ok('/api/public/tables', 'POST', body(name, extra), out)
const no = (status, name, extra) => refused(status, '/api/public/tables', 'POST', body(name, extra), out)
const look = (q) => ok('/api/public/sittings?' + new URLSearchParams(q), 'GET', null, out)
const see = () => ok('/api/public/table/' + token, 'GET', null, out)
const floor = (date = '2027-03-12') => ok('/api/floor?date=' + date)

await test('sittings follow the week and the season', async () => {
  const names = async (date) => (await look({ date, covers: 2 })).sittings.map((s) => s.sitting)
  assert.deepEqual(await names('2027-03-14'), ['Sunday roast', 'Cream tea'])
  assert.deepEqual(await names('2027-03-15'), [])
  assert.ok((await names('2027-06-04')).includes('Summer supper') && !(await names('2027-03-12')).includes('Summer supper'))
})
await test('the smallest table that fits', async () => {
  token = (await book('ann', { allergies: 'nuts' })).token
  await book('bea'); await book('cy')
  assert.deepEqual((await floor()).sittings.find((s) => s.sitting === 'Lunch').list.map((r) => r.tbl), ['Citrus 1', 'Vine 1', 'Vine 2'])
  await no(409, 'ann')
  await book('dee'); await book('eve')
  await no(409, 'fay')
  await no(409, 'big', { covers: 9 })
  await no(409, 'few', { private: 'yes', covers: 4 })
  await book('big', { covers: 10, private: 'yes' })
  await no(409, 'other', { covers: 8, private: 'yes' })
})
await test('picks and allergies reach the right people', async () => {
  sam = await h.staff()
  time = new Date('2027-03-12T09:00:00')
  await ok('/api/picks', 'POST', { picks: 'tomatoes, basil, basil' }, { cookie: sam })
  assert.deepEqual((await see()).picks, ['tomatoes', 'basil'])
  const lunch = (await floor()).sittings.find((s) => s.sitting === 'Lunch')
  assert.deepEqual([lunch.covers, lunch.allergies], [20, 1])
})
await test('two missed tables means ringing', async () => {
  const miss = async (date) => { time = new Date(date + 'T14:00:00'); const r = (await floor(date)).sittings.find((s) => s.sitting === 'Lunch').list.find((x) => x.name === 'bea'); await ok(`/api/reservations/${r.id}`, 'POST', { state: 'no-show' }, { cookie: sam }) }
  await miss('2027-03-12')
  await book('bea', { date: '2027-03-17' })
  await miss('2027-03-17')
  await no(409, 'bea', { date: '2027-03-24' })
})
await test('closing a day cancels and tells', async () => {
  token = (await book('gus', { date: '2027-03-19' })).token
  await refused(403, '/api/closed', 'POST', { date: '2027-03-19', why: 'x' }, { cookie: sam })
  await ok('/api/closed', 'POST', { date: '2027-03-19', why: 'Boiler' })
  assert.equal((await see()).state, 'cancelled')
  await no(409, 'hal', { date: '2027-03-19' })
  token = (await book('Zed', { date: '2027-03-18' })).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('tables_free', { date: '2027-03-26', covers: 2 })).content[0].text; assert.ok(t.includes('Brunch') && !t.includes('Zed')) })
await h.screens([['Closures', 'Boiler'], ['Admin', 'API keys'], ['Tables', 'Picked this morning']], { start: '/?admin', publicPages: ['/?table=' + token] })
await h.done()
