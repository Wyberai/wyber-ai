import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T06:30:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let R, sam
const home = (cookie) => ok('/api/home', 'GET', null, cookie ? { cookie } : {})
const morning = async (date) => { time = new Date(`${date}T06:30:00`); const m = await ok(`/api/routines/${R}/start`, 'POST', { stiff: 4 }); time = new Date(time.getTime() + 60000); await ok(`/api/mornings/${m.id}/finish`, 'POST', { stiff: 2 }) }

await test('your own routine', async () => {
  await refused(400, '/api/routines', 'POST', { name: 'x', steps: ['Backflip'] })
  await ok('/api/routines', 'POST', { name: 'Tiny', steps: ['Neck rolls', 'Side bend'], seconds: 20 })
  R = (await home()).routines.find((r) => r.name === 'Tiny').id
})
await test('held only when the time passed', async () => {
  const m = await ok(`/api/routines/${R}/start`, 'POST', { stiff: 4 })
  await refused(409, `/api/mornings/${m.id}/finish`, 'POST', { stiff: 2 })
  await morning('2027-03-09')
  await morning('2027-03-10')
  const d = await home()
  assert.deepEqual([d.streak, d.eased, d.routines.find((r) => r.id === R).stage, d.routines[0].seconds], [2, 2, 'held', 300])
})
await test('mornings are private', async () => { sam = await h.staff(); assert.equal((await home(sam)).streak, 0) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('stretch_streak', {})).content[0].text.includes('done_today')) })
await h.screens([['Make', 'Your own routine'], ['Mornings', 'Last four weeks'], ['Me⚙', 'home screen'], ['Stretch', 'Tiny']])
await h.done()
