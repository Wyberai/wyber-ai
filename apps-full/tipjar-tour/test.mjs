import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let P, A, B
const tour = () => ok('/api/tour')
const plan = (time, minutes, extra = {}) => ({ pitch: P, date: '2027-03-10', time, minutes, ...extra })

await test('pitch rules and clashes', async () => {
  await ok('/api/pitches', 'POST', { name: 'Cross', max_minutes: 60 })
  P = (await tour()).pitches[0].id
  await refused(400, '/api/sets_', 'POST', plan('10:00', 90))
  await ok('/api/sets_', 'POST', plan('10:00', 60))
  await refused(409, '/api/sets_', 'POST', plan('10:30', 30))
  await ok('/api/sets_', 'POST', plan('11:00', 30))
  ;[A, B] = (await tour()).coming.map((s) => s.id)
})
await test('play, list songs, count the hat', async () => {
  await refused(409, `/api/sets_/${A}/song`, 'POST', { title: 'x' })
  await ok(`/api/sets_/${A}/start`, 'POST', {})
  await refused(409, `/api/sets_/${B}/start`, 'POST', {})
  await ok(`/api/sets_/${A}/song`, 'POST', { title: 'Harbour' })
  const live = await ok('/api/public/gigs', 'GET', null, { cookie: '' })
  assert.deepEqual([live.now.song, live.coming.length, JSON.stringify(live).includes('cash')], ['Harbour', 1, false])
  await ok(`/api/sets_/${A}/finish`, 'POST', { cash: 3000, card: 600 })
  await refused(409, `/api/sets_/${A}`, 'DELETE')
})
await test('what pays per hour', async () => {
  await ok(`/api/sets_/${B}/finish`, 'POST', { cash: 600 })
  const w = (await tour()).worth
  assert.deepEqual([w.total, w.pitches[0].value, w.hours[0].name, w.hours[0].value, w.songs[0].name], [4200, 2800, '10:00', 3600, 'Harbour'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('best_pitches', {})).content[0].text.includes('Cross')) })
await h.screens([['Pays', 'Per hour, by pitch'], ['Pitches', 'Page for your audience'], ['Me⚙', 'home screen'], ['Sets', 'Plan a set']], { publicPages: ['/?gigs'] })
await h.done()
