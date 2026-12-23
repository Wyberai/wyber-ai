import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, scramble, average } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T19:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam
const timer = (cookie) => ok('/api/timer', 'GET', null, cookie ? { cookie } : {})
const solve = async (ms, cookie) => { const d = await timer(cookie); await ok('/api/solves', 'POST', { puzzle: '3x3', ms, scramble: d.scramble }, cookie ? { cookie } : {}) }

await test('scrambles do not cancel themselves', async () => {
  const axis = { R: 0, L: 0, U: 1, D: 1, F: 2, B: 2 }
  for (let n = 0; n < 200; n++) { const m = scramble('3x3').split(' '); assert.equal(m.length, 20); for (let i = 1; i < m.length; i++) { assert.notEqual(m[i][0], m[i - 1][0]); if (i > 1) assert.ok(!(axis[m[i][0]] === axis[m[i - 1][0]] && axis[m[i][0]] === axis[m[i - 2][0]])) } }
  assert.ok(scramble('4x4').split(' ').length === 40 && !/[LDB]/.test(scramble('2x2')))
})
await test('averages drop best and worst', async () => {
  assert.equal(average([10, 20, 30, 40, 500]), 30)
  assert.equal(average([10, 20, 30, 40, Infinity]), 30)
  assert.equal(average([10, 20, 30, Infinity, Infinity]), Infinity)
})
await test('one solve per scramble', async () => {
  const d = await timer()
  assert.equal((await timer()).scramble, d.scramble)
  await ok('/api/solves', 'POST', { puzzle: '3x3', ms: 20000, scramble: d.scramble })
  await refused(409, '/api/solves', 'POST', { puzzle: '3x3', ms: 1000, scramble: d.scramble })
  for (const ms of [21000, 22000, 23000, 30000]) await solve(ms)
  const s = (await timer()).stats
  assert.deepEqual([s.best, s.ao5, s.ao12], [20000, 22000, null])
})
await test('penalties and privacy', async () => {
  const d = await timer()
  await ok(`/api/solves/${d.solves.at(-1).id}/penalty`, 'POST', { penalty: 'dnf' })
  assert.deepEqual([(await timer()).stats.best, (await timer()).stats.ao5], [21000, 25000])
  sam = await h.staff()
  await refused(404, '/api/solves/' + d.solves[0].id, 'DELETE', null, { cookie: sam })
  await solve(15000, sam)
  assert.equal((await timer()).club[0].name, 'Sam Staff')
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 6); const mcp = await h.mcp(); assert.ok((await mcp('club_times', {})).content[0].text.includes('best_ao5')) })
await h.screens([['Times', 'Download my times'], ['Club', 'table'], ['Me⚙', 'home screen'], ['Timer', 'Hold, then release']])
await h.done()
