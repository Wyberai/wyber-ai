import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, timetable, price } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, V
const out = { cookie: '' }
const body = (school, extra) => ({ date: '2027-04-14', show: 'Moon stories', classes: 'A, 20\nB, 30', miles: 30, extras: ['Teacher pack'], width: 8, length: 9, height: 4, school, name: 'n', postcode: 'AB1', phone: '1', email: 'o@example.test', ...extra })
const see = () => ok('/api/public/visit/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/visit/' + token, 'POST', b, out)
const act = (b) => ok(`/api/visits/${V}`, 'POST', b, { cookie: sam })

await test('classes into shows of thirty', async () => {
  const t = timetable([{ name: 'A', pupils: 14 }, { name: 'B', pupils: 30 }, { name: 'C', pupils: 15 }, { name: 'D', pupils: 45 }])
  assert.deepEqual(t.map((s) => [s.time, s.seats]), [['09:30', 29], ['10:15', 30], ['11:00', 30], ['13:00', 15]])
  assert.deepEqual(t[2].classes, ['D (part 1)'])
  assert.equal(price(2, 30, ['Teacher pack']), 32000 + 6000 + 900 + 1500)
})
await test('one school a day, a week ahead, in a hall that fits', async () => {
  await refused(400, '/api/public/visits', 'POST', body('x', { date: '2027-03-15' }), out)
  await refused(409, '/api/public/visits', 'POST', body('x', { height: 3 }), out)
  await refused(409, '/api/public/visits', 'POST', body('x', { date: '2027-04-18' }), out)
  token = (await ok('/api/public/visits', 'POST', body('Ash'), out)).token
  await refused(409, '/api/public/visits', 'POST', body('x'), out)
})
await test('questions after confirming, answered by the astronomer', async () => {
  await refused(409, '/api/public/visit/' + token, 'POST', { what: 'ask', question: 'q' }, out)
  await say({ what: 'confirm' })
  await say({ what: 'ask', question: 'Why is Mars red?' })
  sam = await h.staff()
  const v = (await ok('/api/van')).visits[0]; V = v.id
  await act({ what: 'answer', question: v.questions[0].id, answer: 'Rusty dust' })
  assert.equal((await see()).questions[0].answer, 'Rusty dust')
})
await test('teacher pack after the visit', async () => {
  await refused(409, `/api/visits/${V}`, 'POST', { what: 'done' })
  assert.equal((await see()).pack, false)
  time = new Date('2027-04-14T16:00:00')
  await act({ what: 'done' }); await act({ what: 'paid' })
  assert.equal((await see()).pack, true)
  await refused(409, `/api/visits/${V}`, 'POST', { what: 'release' })
})
await test('no late cancelling from the page', async () => {
  token = (await ok('/api/public/visits', 'POST', body('Bay', { date: '2027-04-28' }), out)).token
  time = new Date('2027-04-20T09:00:00')
  await refused(409, '/api/public/visit/' + token, 'POST', { what: 'cancel' }, out)
  token = (await ok('/api/public/visits', 'POST', body('Zed School', { date: '2027-06-09' }), out)).token
  await say({ what: 'confirm' }); await say({ what: 'ask', question: 'How big is the sun?' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('van_free', { date: '2027-07-07' })).content[0].text; assert.ok(t.includes('true') && !t.includes('Zed')) })
await h.screens([['Unanswered', 'How big is the sun'], ['Admin', 'API keys'], ['Visits', 'Zed School']], { start: '/?admin', publicPages: ['/?visit=' + token] })
await h.done()
