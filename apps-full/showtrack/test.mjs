import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T21:00:00') })
const { test, ok, refused } = h
await h.owner()
let A, sam
const shows = (cookie) => ok('/api/shows', 'GET', null, cookie ? { cookie } : {})
const show = async () => (await shows()).shows.find((s) => s.id === A)
const watch = (n) => ok(`/api/shows/${A}/watch`, 'POST', { n })

await test('seasons given as a list', async () => {
  await refused(400, '/api/shows', 'POST', { title: 'x', seasons: 'ten' })
  await ok('/api/shows', 'POST', { title: 'Keepers', seasons: '3, 2' })
  await refused(409, '/api/shows', 'POST', { title: 'Keepers', seasons: '1' })
  A = (await shows()).shows[0].id
  assert.deepEqual([(await show()).stage, (await show()).next], ['queued', { season: 1, episode: 1 }])
})
await test('next episode rolls over the season', async () => {
  await watch(3)
  assert.deepEqual((await show()).next, { season: 2, episode: 1 })
  await watch(2)
  assert.deepEqual([(await show()).stage, (await show()).next], ['watched', null])
  await refused(409, `/api/shows/${A}/watch`, 'POST', {})
  await watch(-1)
  assert.deepEqual([(await show()).next, (await shows()).week], [{ season: 2, episode: 2 }, 4])
})
await test('a new season reopens it', async () => {
  await watch(1)
  await ok(`/api/shows/${A}/season`, 'POST', { date: '2027-03-01' })
  assert.equal((await show()).arrived, true)
  await ok(`/api/shows/${A}/season`, 'POST', { episodes: 4 })
  assert.deepEqual([(await show()).stage, (await show()).next, (await show()).arrived], ['watching', { season: 3, episode: 1 }, false])
  await ok(`/api/shows/${A}/score`, 'POST', { score: 9 })
})
await test('lists are personal', async () => { sam = await h.staff(); assert.equal((await shows(sam)).shows.length, 0); await refused(404, `/api/shows/${A}/watch`, 'POST', {}, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('mark_watched', { title: 'keepers' })).content[0].text.includes('2')) })
await h.screens([['Queue', 'Add a series'], ['Done', 'Finished series'], ['Me⚙', 'home screen'], ['Now', 'Keepers']])
await h.done()
