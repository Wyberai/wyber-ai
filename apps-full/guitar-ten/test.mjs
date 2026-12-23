import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T19:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let C, sam
const data = (cookie) => ok('/api/practice', 'GET', null, cookie ? { cookie } : {})
const drill = async (id) => (await data()).drills.find((d) => d.id === id)
const play = (bpm, clean = true) => ok(`/api/drills/${C}/play`, 'POST', { bpm, clean })

await test('starters fill a ten minute session', async () => {
  await ok('/api/starters', 'POST', {})
  await ok('/api/starters', 'POST', {})
  const d = await data()
  assert.deepEqual([d.drills.length, d.session.minutes, d.session.ids[0]], [4, 10, d.drills[0].id])
  C = d.drills[1].id
})
await test('only clean tempos count towards the target', async () => {
  assert.deepEqual([(await drill(C)).tempo, (await drill(C)).stage], [48, 'new'])
  await play(90, false)
  assert.deepEqual([(await drill(C)).best, (await drill(C)).stage], [0, 'shaky'])
  await play(60)
  assert.equal((await drill(C)).tempo, 64)
  await play(80)
  assert.equal((await drill(C)).stage, 'practised')
})
await test('a longer drill list stays inside ten minutes, neglected first', async () => {
  await ok('/api/drills', 'POST', { name: 'Solo', kind: 'riff', minutes: 3, target: 100 })
  const d = await data()
  assert.ok(d.session.minutes <= 10 && d.session.ids.includes(d.drills.at(-1).id) && !d.session.ids.includes(C))
  time = new Date('2027-03-11T19:00:00')
  assert.equal((await data()).streak, 1)
})
await test('drills are personal', async () => { sam = await h.staff(); assert.equal((await data(sam)).drills.length, 0); await refused(404, `/api/drills/${C}/play`, 'POST', { bpm: 90 }, { cookie: sam }) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('practice_progress', {})).content[0].text.includes('Solo')) })
await h.screens([['Drills', 'Add a drill'], ['Me⚙', 'home screen'], ['Ten', 'Played clean']])
await h.done()
