import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let B, sam
const nest = async () => (await ok('/api/nest')).babies[0]
const mark = (s, cookie, status) => (status ? refused(status, `/api/babies/${B}/${s}`, 'POST', {}, cookie ? { cookie } : {}) : ok(`/api/babies/${B}/${s}`, 'POST', {}, cookie ? { cookie } : {}))
const at = (t) => { time = new Date('2027-03-' + t) }

await test('settling, asleep, awake, by either carer', async () => {
  await ok('/api/babies', 'POST', { name: 'Noor', born: '2026-09-01' })
  B = (await nest()).id
  sam = await h.staff()
  await mark('awake', null, 409)
  await mark('settling')
  await mark('settling', sam, 409)
  at('10T09:15:00')
  assert.equal((await mark('asleep', sam)).stage, 'asleep')
  at('10T10:45:00')
  const v = await mark('awake')
  assert.deepEqual([v.stage, v.today], ['awake', 90])
})
await test('earlier sleeps cannot overlap or cross the future', async () => {
  await refused(409, `/api/babies/${B}/past`, 'POST', { asleep: '2027-03-10T10:00', awake: '2027-03-10T10:30' })
  await refused(400, `/api/babies/${B}/past`, 'POST', { asleep: '2027-03-11T01:00', awake: '2027-03-11T02:00' })
  await ok(`/api/babies/${B}/past`, 'POST', { asleep: '2027-03-09T23:00', awake: '2027-03-10T01:00' })
  const v = await nest()
  assert.deepEqual([v.today, v.week.at(-2).minutes], [150, 60])
})
await test('usual time awake appears with enough history', async () => {
  for (const [a, b] of [['2027-03-10T01:30', '2027-03-10T03:00'], ['2027-03-10T05:00', '2027-03-10T06:30']]) await ok(`/api/babies/${B}/past`, 'POST', { asleep: a, awake: b })
  assert.equal((await nest()).usualAwake, 120)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('baby_sleep_now', {})).content[0].text.includes('Noor')) })
await h.screens([['Week', 'hours asleep'], ['Family', 'Add a baby'], ['Me⚙', 'home screen'], ['Now', 'night wake']])
await h.done()
