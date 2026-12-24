import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, points } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T21:00:00') })
const { test, ok, refused } = h
await h.owner()
let B, token
const out = { cookie: '' }
const card = async () => (await ok('/api/card')).bouts[0]
const key = 'abcdef012345'
const guest = (body) => ok('/api/public/room/' + token, 'POST', { key, name: 'Gus', ...body }, out)

await test('ten-point must', async () => {
  assert.deepEqual(points({ winner: 'red' }), { red: 10, blue: 9 })
  assert.deepEqual(points({ winner: 'red', blueDown: 2 }), { red: 10, blue: 7 })
  assert.deepEqual(points({ winner: 'even', redFoul: 1 }), { red: 9, blue: 10 })
})
await test('rounds in order', async () => {
  await ok('/api/bouts', 'POST', { red: 'Ames', blue: 'Bell', rounds: 3 })
  ;({ id: B, token } = await card())
  await refused(409, `/api/bouts/${B}/score`, 'POST', { round: 2, winner: 'red' })
  await refused(400, `/api/bouts/${B}/score`, 'POST', { round: 4, winner: 'red' })
  await refused(400, `/api/bouts/${B}/score`, 'POST', { round: 1, winner: 'me' })
  await ok(`/api/bouts/${B}/score`, 'POST', { round: 1, winner: 'red' })
  await ok(`/api/bouts/${B}/score`, 'POST', { round: 2, winner: 'red' })
  assert.deepEqual([(await card()).stage, (await card()).mine.red], ['live', 20])
})
await test('no peeking before you score the round', async () => {
  let v = await ok(`/api/public/room/${token}?key=${key}`, 'GET', null, out)
  assert.deepEqual([v.others[0].rounds.length, v.others[0].red], [0, undefined])
  v = await guest({ round: 1, winner: 'blue' })
  assert.equal(v.others[0].rounds.length, 1)
  await refused(400, `/api/public/room/${token}?key=x`, 'GET', null, out)
})
await test('the room gives its verdict', async () => {
  await guest({ round: 2, winner: 'blue' })
  await ok(`/api/bouts/${B}/over`, 'POST', { result: 'Ames on points' })
  await refused(409, '/api/public/room/' + token, 'POST', { key, name: 'Gus', round: 3, winner: 'red' }, out)
  const b = await card()
  assert.deepEqual([b.stage, b.verdict, b.others[0].blue], ['scored', 'draw', 20])
  const mcp = await h.mcp()
  assert.ok((await mcp('fight_scorecards', {})).content[0].text.includes('Ames on points'))
})
await h.screens([['Add', 'Add a bout'], ['Me⚙', 'home screen'], ['Card', 'Room link']], { publicPages: ['/?room=' + token] })
await h.done()
