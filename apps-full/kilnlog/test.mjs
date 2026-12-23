import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, curve, planned } from './app.mjs'

let time = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let n, m, token
const post = (what, body) => ok(`/api/firings/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/firings/${n}/${what}`, 'POST', body ?? {})

await test('the curve follows ramps and holds', async () => {
  const c = curve([{ rate: 100, to: 520, hold: 30 }, { rate: 200, to: 920, hold: 0 }])
  assert.deepEqual(c, [[0, 20], [300, 520], [330, 520], [450, 920]])
  assert.equal(planned(c, 150), 270); assert.equal(planned(c, 315), 520); assert.equal(planned(c, 999), 920)
})
await test('shelves have a limit and pieces are priced by size', async () => {
  await ok('/api/members', 'POST', { name: 'M' })
  ;[{ id: m, token }] = await ok('/api/members')
  n = (await ok('/api/firings', 'POST', { programmeId: 'bisque', date: '2027-03-01' })).number
  await no(409, 'start')
  await post('pieces', { memberId: m, what: 'Pot', shelf: 1, units: 10 })
  await no(409, 'pieces', { memberId: m, what: 'Big', shelf: 1, units: 3 })
  await no(400, 'pieces', { memberId: m, what: 'x', shelf: 9, units: 1 })
  assert.equal((await ok('/api/members'))[0].owing, 0)
})
await test('one kiln; readings compared with the plan', async () => {
  await post('start')
  await no(409, 'pieces', { memberId: m, what: 'late', shelf: 2, units: 1 })
  const other = (await ok('/api/firings', 'POST', { programmeId: 'glaze', date: '2027-03-02' })).number
  await ok(`/api/firings/${other}/pieces`, 'POST', { memberId: m, what: 'x', shelf: 1, units: 1 })
  await refused(409, `/api/firings/${other}/start`, 'POST', {})
  time = new Date('2027-03-01T10:00:00')
  await post('reading', { temp: 200 })
  assert.equal((await ok('/api/firings/' + n)).last.off, 20)
})
await test('the kiln opens only when a reading says it is cool', async () => {
  await no(409, 'unload')
  await post('cool')
  await no(409, 'unload')
  time = new Date('2027-03-02T10:00:00')
  await post('reading', { temp: 80 })
  await post('unload', { notes: 'Good' })
  assert.equal((await ok('/api/members'))[0].owing, 1500)
})
await test('members see theirs; settling once', async () => {
  const p = await ok('/api/public/member/' + token, 'GET', null, out)
  assert.ok(p.pieces.some((x) => x.what === 'Pot'))
  await ok(`/api/members/${m}/settle`, 'POST', {})
  await refused(409, `/api/members/${m}/settle`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('firing', { number: n })).content[0].text.includes(token)) })
await h.screens([['Programmes', 'Glaze cone 6'], ['Members', 'Their page'], ['Settings', 'Webhooks'], ['Kiln', 'Bisque cone 04']], { publicPages: ['/?member=' + token] })
await h.done()
