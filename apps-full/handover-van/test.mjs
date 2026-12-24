import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T06:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let V, sam, checks
const yard = () => ok('/api/yard')
const fine = () => Object.fromEntries(checks.map((c) => [c, true]))
const walk = (extra) => ok('/api/walks', 'POST', { van: V, miles: 100, fuel: 4, answers: fine(), ...extra }, { cookie: sam })

await test('every check answered, every fault described', async () => {
  await ok('/api/vans', 'POST', { reg: 'ab12 cde' })
  const d = await yard()
  V = d.vans[0].id; checks = d.checks
  sam = await h.staff()
  await refused(400, '/api/walks', 'POST', { van: V, miles: 100, fuel: 4, answers: {} })
  await refused(400, '/api/walks', 'POST', { van: V, miles: 100, fuel: 4, answers: { ...fine(), [checks[0]]: false } })
  assert.equal((await walk({})).drive, true)
  assert.equal((await yard()).vans[0].stage, 'OK')
  await refused(400, '/api/walks', 'POST', { van: V, miles: 50, fuel: 4, answers: fine() })
})
await test('a serious defect holds the van for everyone', async () => {
  const r = await walk({ miles: 120, answers: { ...fine(), [checks[0]]: false }, defects: [{ check: checks[0], area: 'front', what: 'Tyre split', serious: true }] })
  assert.equal(r.drive, false)
  time = new Date('2027-03-11T06:00:00')
  assert.equal((await walk({ miles: 120 })).drive, false)
  const v = (await yard()).vans[0]
  assert.deepEqual([v.stage, v.off, v.open.length], ['defect', true, 1])
  await refused(403, `/api/defects/${v.open[0].id}/fix`, 'POST', { fix: 'x' }, { cookie: sam })
  await ok(`/api/defects/${v.open[0].id}/fix`, 'POST', { fix: 'New tyre' })
  await refused(409, `/api/defects/${v.open[0].id}/fix`, 'POST', { fix: 'again' })
  assert.equal((await walk({ miles: 130 })).drive, true)
})
await test('export and MCP', async () => { assert.equal((await ok('/api/export')).rows.length, 2); const mcp = await h.mcp(); assert.ok((await mcp('fleet_status', {})).content[0].text.includes('AB12 CDE')) })
await h.screens([['Log', 'Walkarounds'], ['Fleet', 'Add a vehicle'], ['Me⚙', 'home screen'], ['Yard', 'AB12']])
await h.done()
