import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:30:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let a, b, c, court, other
const club = (date = '2027-03-02') => ok('/api/club?date=' + date)
const join = async (name) => (await ok('/api/public/join', 'POST', { name, email: name + '@example.test', level: 1 }, out))
const act = (who, body, status) => (status ? refused(status, '/api/public/me/' + who.token, 'POST', body, out) : ok('/api/public/me/' + who.token, 'POST', body, out))
const book = (who, hour, extra, status) => act(who, { action: 'book', court, date: '2027-03-02', hour, ...extra }, status)

await test('one booking per court hour, inside opening times', async () => {
  ;[a, b, c] = [await join('a'), await join('b'), await join('c')]
  ;[court, other] = (await club()).courts.map((x) => x.id)
  await book(a, 9)
  await book(b, 9, {}, 409)
  await book(b, 6, {}, 400)
  await book(b, 9, { date: '2027-03-01' }, 409)
  await book(b, 9, { date: '2027-04-09' }, 400)
})
await test('peak and weekend hours cost more', async () => {
  const mine = (await book(a, 18)).mine
  assert.deepEqual(mine.map((m) => m.price), [1200, 2000])
  assert.equal((await ok('/api/public/day?date=2027-03-06', 'GET', null, out)).peak[9], 2000)
})
await test('fair use limits how much one player holds', async () => {
  await book(a, 12)
  await book(a, 13, {}, 409)
})
await test('an open game fills, then stops taking players', async () => {
  const mine = (await book(b, 15, { spaces: 1 })).mine
  await act(b, { action: 'join', booking: mine[0].id }, 409)
  await act(c, { action: 'join', booking: mine[0].id })
  await act(a, { action: 'join', booking: mine[0].id }, 409)
  const pub = JSON.stringify(await ok('/api/public/day?date=2027-03-02', 'GET', null, out))
  assert.ok(!pub.includes('example.test'))
  await act(b, { action: 'cancel', booking: mine[0].id })
  assert.ok((await ok('/api/outbox')).some((m) => m.recipient === 'c@example.test' && m.subject.startsWith('Game off')))
})
await test('a weekly block reports the clashes', async () => {
  const r = await ok('/api/block', 'POST', { court, date: '2027-03-02', hour: 9, weeks: 3, note: 'Coaching' })
  assert.deepEqual([r.made, r.clashes], [2, ['2027-03-02']])
  await book(b, 9, { date: '2027-03-09' }, 409)
  await book(b, 9, { court: other })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('free_courts', { date: '2027-03-02' })).content[0].text.includes('example')) })
await h.screens([['Use', 'players'], ['Settings', 'Webhooks'], ['Courts', 'Block court']], { publicPages: ['/?join', '/?me=' + a.token] })
await h.done()
