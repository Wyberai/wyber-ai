import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, parseMoves } from './app.mjs'

let time = new Date('2027-03-10T19:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let L, sam
const study = (cookie) => ok('/api/study', 'GET', null, cookie ? { cookie } : {})
const review = (answers) => ok(`/api/lines/${L}/review`, 'POST', { answers })

await test('moves are read and checked', async () => {
  assert.deepEqual(parseMoves('1. e4 e5 2.Nf3 0-0'), ['e4', 'e5', 'Nf3', 'O-O'])
  await refused(400, '/api/lines', 'POST', { name: 'x', moves: 'e4 banana' })
  await refused(400, '/api/lines', 'POST', { name: 'x', moves: 'e4' })
  await ok('/api/lines', 'POST', { name: 'Scotch', side: 'black', moves: '1. e4 e5 2. Nf3 Nc6 3. d4 exd4' })
  L = (await study()).lines[0].id
})
await test('right answers space out, mistakes return tomorrow', async () => {
  await refused(400, `/api/lines/${L}/review`, 'POST', { answers: ['e5'] })
  assert.deepEqual(await review(['e5', 'nc6', 'd4']).then((r) => [r.clean, r.wrong.length]), [false, 2])
  let l = (await study()).lines[0]
  assert.deepEqual([l.due, l.stage, l.misses], ['2027-03-11', 'testing', 1])
  time = new Date('2027-03-11T19:00:00')
  assert.equal((await review(['e5', 'Nc6', 'ed4'])).next, '2027-03-14')
  await review(['e5', 'Nc6', 'exd4']); await review(['e5', 'Nc6', 'exd4'])
  l = (await study()).lines[0]
  assert.deepEqual([l.stage, l.isDue], ['known', false])
})
await test('study is private', async () => { sam = await h.staff(); assert.equal((await study(sam)).lines.length, 0); await refused(404, '/api/lines/' + L, 'DELETE', null, { cookie: sam }) })
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 2); const mcp = await h.mcp(); await mcp('add_line', { name: 'London', moves: 'd4 d5 Bf4' }); assert.ok((await mcp('openings_due', {})).content[0].text.includes('London')) })
await h.screens([['Lines', 'Add a line'], ['Progress', 'Most missed'], ['Me⚙', 'home screen'], ['Drill', 'London']])
await h.done()
