import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T21:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, mine
const jar = (cookie) => ok('/api/jar', 'GET', null, cookie ? { cookie } : {})
const save = (line, extra = {}) => ok('/api/entries', 'POST', { line, ...extra })

await test('one line a day, rewritten in place', async () => {
  await refused(400, '/api/entries', 'POST', { line: '' })
  await refused(400, '/api/entries', 'POST', { line: 'x', date: '2027-03-11' })
  await save('Draft', { draft: true })
  assert.equal((await jar()).streak, 0)
  await save('Saw a heron', { mood: 5 })
  await save('Yesterday', { date: '2027-03-09', mood: 3 })
  await save('A year back', { date: '2026-03-10', mood: 1 })
  const d = await jar()
  mine = d.todays.id
  assert.deepEqual([d.count, d.streak, d.todays.line, d.onThisDay[0].line, d.months.at(-1).value], [3, 2, 'Saw a heron', 'A year back', 4])
})
await test('nobody reads anybody else', async () => {
  sam = await h.staff()
  assert.equal((await jar(sam)).count, 0)
  await refused(404, `/api/entries/${mine}`, 'DELETE', null, { cookie: sam })
  await refused(404, '/api/shake', 'GET', null, { cookie: sam })
  await ok('/api/entries', 'POST', { line: 'Sam secret heron' }, { cookie: sam })
  assert.equal((await ok('/api/search?q=HERON')).found.length, 1)
  assert.equal((await ok('/api/export')).rows.length, 4)
})
await test('MCP sees only the owner', async () => { const mcp = await h.mcp(); const t = (await mcp('search_my_journal', { words: 'heron' })).content[0].text; assert.ok(t.includes('Saw a heron') && !t.includes('secret')) })
await h.screens([['Past', 'Shake the jar'], ['Mood', 'Download my lines'], ['Me⚙', 'home screen'], ['Today', 'One line for today']])
await h.done()
