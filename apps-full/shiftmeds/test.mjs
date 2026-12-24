import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let R, B1, B2
const ward = () => ok('/api/ward')
const bed = async (i) => (await ward()).round.beds[i]
const tickAll = async (bid) => { for (const i of (await ward()).items) await ok(`/api/beds/${bid}/tick`, 'POST', { label: i.label }) }

await test('bed numbers only, one round a shift', async () => {
  await refused(400, '/api/rounds', 'POST', { beds: 'Mrs Smith' })
  await ok('/api/rounds', 'POST', { beds: '2, 10 1' })
  await refused(409, '/api/rounds', 'POST', { beds: '3' })
  const r = (await ward()).round
  assert.deepEqual(r.beds.map((b) => b.bed), ['1', '2', '10'])
  R = r.id; [B1, B2] = [r.beds[0].id, r.beds[1].id]
})
await test('a bed is checked when every item is ticked', async () => {
  await refused(404, `/api/beds/${B1}/tick`, 'POST', { label: 'Nope' })
  await tickAll(B1)
  assert.equal((await bed(0)).state, 'checked')
  await refused(409, `/api/beds/${B1}/flag`, 'POST', { answer: 'x' })
})
await test('sign-off needs every bed, and flags answered or handed over', async () => {
  await refused(409, `/api/rounds/${R}/sign`, 'POST', {})
  await ok(`/api/beds/${B2}/flag`, 'POST', { flag: 'Line to review' })
  await tickAll((await bed(2)).id)
  await refused(409, `/api/rounds/${R}/sign`, 'POST', {})
  await ok(`/api/rounds/${R}/sign`, 'POST', { carry: true })
  await refused(409, `/api/beds/${B1}/tick`, 'POST', { label: 'Chart reviewed' })
})
await test('open flags reach the next shift', async () => {
  time = new Date('2027-03-10T16:00:00')
  assert.equal((await ward()).round, null)
  await ok('/api/rounds', 'POST', { beds: '1 2' })
  const b = await bed(1)
  assert.deepEqual([b.flag, b.state], ['Line to review', 'flagged'])
  await ok(`/api/beds/${b.id}/flag`, 'POST', { answer: 'Reviewed' })
  assert.equal((await bed(1)).state, 'pending')
  time = new Date('2027-03-11T02:00:00')
  const d = await ward()
  assert.deepEqual([d.shift, d.date], ['night', '2027-03-10'])
  time = new Date('2027-03-10T16:00:00')
  const mcp = await h.mcp()
  assert.ok((await mcp('round_status', {})).content[0].text.includes('outstanding'))
})
await h.screens([['History', 'signed'], ['List', 'The checklist'], ['Me⚙', 'home screen'], ['Round', 'Bed 1']])
await h.done()
