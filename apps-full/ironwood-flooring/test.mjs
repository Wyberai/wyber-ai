import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, guide, area } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, J, K
const out = { cookie: '' }
const body = (name, extra) => ({ name, address: name + ' Rd', work: 'Sand and seal', finish: 'Hardwax', rooms: [{ name: 'Lounge', w: 4, l: 5 }], phone: '1', email: 'w@example.test', ...extra })
const act = (b, jid = J) => ok(`/api/jobs/${jid}`, 'POST', b, { cookie: sam })
const no = (b, jid = J) => refused(409, `/api/jobs/${jid}`, 'POST', b)
const see = () => ok('/api/public/floor/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/floor/' + token, 'POST', b, out)
const quoteIt = { what: 'quote', price: 60000, days: 3, stains: ['Walnut', 'Natural'] }

await test('guide from room sizes, with a minimum', async () => {
  assert.deepEqual([area([{ w: 4, l: 5 }, { w: 2, l: 1.5 }]), guide('Sand and seal', [{ w: 4, l: 5 }]), guide('Gap filling', [{ w: 1, l: 2 }])], [23, 56000, 22000])
  await refused(400, '/api/public/jobs', 'POST', body('x', { rooms: [] }), out)
  token = (await ok('/api/public/jobs', 'POST', body('Ann'), out)).token
})
await test('a damp floor is not quoted', async () => {
  sam = await h.staff()
  J = (await ok('/api/van')).jobs[0].id
  await no(quoteIt)
  await act({ what: 'measure', damp: 16 })
  assert.equal((await see()).tooDamp, true)
  await no(quoteIt)
  await act({ what: 'measure', damp: 10 })
  await act(quoteIt)
})
await test('pick from the samples, then dates', async () => {
  await no({ what: 'start', date: '2027-03-18' })
  await refused(400, '/api/public/floor/' + token, 'POST', { what: 'accept', stain: 'Smoked' }, out)
  await say({ what: 'accept', stain: 'Walnut' })
  await act({ what: 'start', date: '2027-03-18' })
  const v = await see()
  assert.deepEqual([v.walk, v.furniture], ['2027-03-23', '2027-03-25'])
})
await test('one crew, one floor at a time', async () => {
  const t2 = (await ok('/api/public/jobs', 'POST', body('Bea'), out)).token
  K = (await ok('/api/van')).jobs.find((j) => j.name === 'Bea').id
  await act({ what: 'measure', damp: 8 }, K); await act(quoteIt, K)
  await ok('/api/public/floor/' + t2, 'POST', { what: 'accept', stain: 'Natural' }, out)
  await no({ what: 'start', date: '2027-03-22' }, K)
  await refused(400, `/api/jobs/${K}`, 'POST', { what: 'start', date: '2027-03-27' })
  await act({ what: 'start', date: '2027-03-23' }, K)
  await no({ what: 'done' })
  time = new Date('2027-03-22T17:00:00')
  await act({ what: 'done' })
  token = (await ok('/api/public/jobs', 'POST', body('Zed'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('floor_guide_price', { work: 'Oil finish', square_metres: 20 })).content[0].text; assert.ok(t.includes('64000')) })
await h.screens([['Diary', 'Bea Rd'], ['Admin', 'API keys'], ['Floors', 'Zed Rd']], { start: '/?admin', publicPages: ['/?floor=' + token] })
await h.done()
