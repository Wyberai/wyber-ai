import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let A, B, L, sam
const bag = () => ok('/api/bag')
const add = (title, tuning) => ok('/api/songs', 'POST', { title, key: 'G', bpm: 100, seconds: 200, tuning })

await test('songs and a timed set', async () => {
  await add('One'); await add('Two', 'Drop D')
  await refused(409, '/api/songs', 'POST', { title: 'One', key: 'A', bpm: 90, seconds: 100 })
  ;[A, B] = (await bag()).songs.map((s) => s.id)
  L = (await ok('/api/setlists', 'POST', { name: 'Club', date: '2027-03-12', slot: 5 })).id
  await ok(`/api/setlists/${L}`, 'POST', { song: A, what: 'add' })
  await ok(`/api/setlists/${L}`, 'POST', { song: B, what: 'add' })
  await refused(409, `/api/setlists/${L}`, 'POST', { song: B, what: 'add' })
  const v = (await bag()).setlists[0]
  assert.deepEqual([v.seconds, v.over, v.warnings], [430, 130, ['Retune to Drop D before Two']])
})
await test('reorder and remove', async () => {
  await refused(409, `/api/setlists/${L}`, 'POST', { song: A, what: 'up' })
  await ok(`/api/setlists/${L}`, 'POST', { song: B, what: 'up' })
  assert.equal((await bag()).setlists[0].songs[0].title, 'Two')
})
await test('ready only when everyone is', async () => {
  sam = await h.staff()
  await ok(`/api/songs/${A}/ready`, 'POST', { level: 2 })
  assert.equal((await bag()).songs[0].stage, 'learning')
  await ok(`/api/songs/${A}/ready`, 'POST', { level: 1 }, { cookie: sam })
  assert.equal((await bag()).songs[0].stage, 'rehearsing')
  await ok(`/api/songs/${A}/ready`, 'POST', { level: 2 }, { cookie: sam })
  assert.equal((await bag()).songs[0].stage, 'nailed')
})
await test('removed songs leave the set', async () => { await ok(`/api/songs/${B}`, 'DELETE'); assert.equal((await bag()).setlists[0].songs.length, 1); await add('Two') })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('next_setlist', {})).content[0].text.includes('Club')) })
await h.screens([['Songs', 'Add a song'], ['Me⚙', 'home screen'], ['Set', 'Stage view']])
await h.done()
