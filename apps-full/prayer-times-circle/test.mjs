import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// 2027-03-10 is a Wednesday.
const h = await harness(build, { now: () => new Date('2027-03-10T12:00:00') })
const { test, ok, refused } = h
await h.owner()
let A, B, G
const out = { cookie: '' }
const circle = () => ok('/api/circle')
const say = (token, body) => ok('/api/public/member/' + token, 'POST', { gathering: G, date: '2027-03-12', ...body }, out)

await test('weekly times appear in the next seven days', async () => {
  await refused(400, '/api/gatherings', 'POST', { name: 'x', weekday: 5, time: '7pm', place: 'y' })
  await ok('/api/gatherings', 'POST', { name: 'Evening', weekday: 5, time: '19:00', place: 'Hall' })
  await ok('/api/gatherings', 'POST', { name: 'Dawn', weekday: 3, time: '06:00', place: 'Hall' })
  const d = await circle()
  assert.deepEqual(d.upcoming.map((u) => [u.name, u.date, u.stage]), [['Dawn', '2027-03-10', 'attended'], ['Evening', '2027-03-12', 'announced']])
  G = d.upcoming[1].id
})
await test('members reply; names stay with hosts', async () => {
  A = (await ok('/api/public/join', 'POST', { name: 'Ann' }, out)).token
  B = (await ok('/api/public/join', 'POST', { name: 'Bo' }, out)).token
  await say(A, { guests: 2 })
  const v = await say(B, {})
  assert.deepEqual([v.upcoming[1].count, v.upcoming[1].mine, v.upcoming[1].names, JSON.stringify(v).includes('Ann')], [4, 0, undefined, false])
  await refused(400, '/api/public/member/' + A, 'POST', { gathering: G, date: '2027-03-11' }, out)
  await say(B, { coming: false })
  assert.deepEqual((await circle()).upcoming[1].names, ['Ann +2'])
})
await test('moved or cancelled, with a notice', async () => {
  await ok(`/api/gatherings/${G}/change`, 'POST', { date: '2027-03-12', time: '20:00', why: 'Hall booked' })
  let d = await circle()
  assert.deepEqual([d.upcoming[1].time, d.notices[0].body.includes('now at 20:00')], ['20:00', true])
  await ok(`/api/gatherings/${G}/change`, 'POST', { date: '2027-03-12', cancel: true })
  await refused(409, '/api/public/member/' + B, 'POST', { gathering: G, date: '2027-03-12' }, out)
  await ok(`/api/gatherings/${G}/change`, 'POST', { date: '2027-03-12', clear: true })
  d = await circle()
  assert.deepEqual([d.upcoming[1].time, d.upcoming[1].cancelled], ['19:00', false])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('this_weeks_gatherings', {})).content[0].text.includes('Evening')) })
await h.screens([['Times', 'Add a weekly gathering'], ['Notices', 'Tell everyone'], ['Me⚙', 'home screen'], ['Week', 'Evening']], { publicPages: ['/?join', '/?m=' + A] })
await h.done()
