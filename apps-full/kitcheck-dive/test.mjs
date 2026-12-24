import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let C, sam
const dive = (cookie) => ok('/api/dive', 'GET', null, cookie ? { cookie } : {})
const mark = (n, okay, extra = {}) => ok(`/api/checks/${C}/mark`, 'POST', { n, ok: okay, ...extra }, { cookie: sam })

await test('you cannot check yourself', async () => {
  await ok('/api/checks', 'POST', { site: 'Wall', mix: 32 })
  C = (await dive()).checks[0].id
  await refused(409, `/api/checks/${C}/mark`, 'POST', { n: 0, ok: true })
  sam = await h.staff()
})
await test('a problem blocks the pass', async () => {
  await refused(400, `/api/checks/${C}/mark`, 'POST', { n: 0, ok: false }, { cookie: sam })
  await mark(0, false, { note: 'Sticky inflator' })
  for (const n of [1, 2, 3, 4]) await mark(n, true)
  assert.equal((await dive()).checks[0].state, 'fix')
  await refused(409, `/api/checks/${C}/pass`, 'POST', { bar: 220 }, { cookie: sam })
  await mark(0, true)
})
await test('low gas and overdue kit block it too', async () => {
  await refused(409, `/api/checks/${C}/pass`, 'POST', { bar: 120 }, { cookie: sam })
  await ok('/api/gear', 'POST', { name: 'Reg', serviced: '2025-01-01', months: 12 })
  await refused(409, `/api/checks/${C}/pass`, 'POST', { bar: 220 }, { cookie: sam })
  const g = (await dive()).gear[0]
  assert.equal(g.overdue, true)
  await refused(404, `/api/gear/${g.id}/serviced`, 'POST', {}, { cookie: sam })
  await ok(`/api/gear/${g.id}/serviced`, 'POST', {})
  await ok(`/api/checks/${C}/pass`, 'POST', { bar: 220 }, { cookie: sam })
  const c = (await dive()).checks[0]
  assert.deepEqual([c.state, c.buddyName, c.bar], ['passed', 'Sam Staff', 220])
  await mark(2, false, { note: 'Clip undone' })
  assert.equal((await dive()).checks[0].state, 'fix')
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 2); const mcp = await h.mcp(); assert.ok((await mcp('todays_buddy_checks', {})).content[0].text.includes('Wall')) })
await h.screens([['Kit', 'Add kit'], ['Me⚙', 'home screen'], ['Checks', 'Wall']])
await h.done()
