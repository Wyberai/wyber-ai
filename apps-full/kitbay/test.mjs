import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const book = (itemId, from, to, opts) => ok('/api/loans', 'POST', { itemId, from, to }, opts)
const no = (status, itemId, from, to, opts) => refused(status, '/api/loans', 'POST', { itemId, from, to }, opts)

await test('no overlaps and no long loans', async () => {
  await book('i1', '2027-03-01', '2027-03-03', as)
  await no(409, 'i1', '2027-03-03', '2027-03-04')
  await no(400, 'i1', '2027-03-04', '2027-03-20')
  await no(400, 'i1', '2027-02-01', '2027-02-02')
  await book('i1', '2027-03-04', '2027-03-05')
})
await test('a tag scan hands out and takes back', async () => {
  await refused(409, '/api/scan', 'POST', { tag: 'cam-02' })
  assert.equal((await ok('/api/scan', 'POST', { tag: 'cam-01' })).action, 'handed out')
  await refused(409, '/api/loans/' + (await ok('/api/loans')).find((l) => l.out_at).id, 'DELETE')
})
await test('late items stay unavailable and block the borrower', async () => {
  clock = new Date('2027-03-10T10:00:00')
  await no(409, 'i1', '2027-03-12', '2027-03-13')
  await no(409, 'i3', '2027-03-12', '2027-03-13', as)
  assert.equal((await ok('/api/items')).find((i) => i.tag === 'CAM-01').state, 'late')
})
await test('damage sends it to repair', async () => {
  const r = await ok('/api/scan', 'POST', { tag: 'CAM-01', fault: 'Cracked screen' })
  assert.equal(r.late, 7)
  await no(409, 'i1', '2027-03-12', '2027-03-13')
  await refused(403, `/api/repairs/${(await ok('/api/repairs'))[0].id}/fixed`, 'POST', { cost: 1 }, as)
  await ok(`/api/repairs/${(await ok('/api/repairs'))[0].id}/fixed`, 'POST', { cost: 4500 })
  await book('i1', '2027-03-12', '2027-03-13', as)
})
await test('calendar', async () => { const w = await ok('/api/week'); assert.equal(w.days.length, 14); assert.ok(w.rows.find((r) => r.tag === 'CAM-01').cells[2].borrower) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('equipment', {})).isError) })
clock = new Date()
await h.screens([['Calendar', 'Next two weeks'], ['Loans', 'returned'], ['Repairs', 'Cracked screen'], ['Settings', 'Webhooks'], ['Shelf', 'CAM-01']])
await h.done()
