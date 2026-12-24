import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let H, V, token
const desk = () => ok('/api/desk')
const book = (b = {}) => ({ home: H, date: '2027-03-10', time: '10:00', visitor: 'Ana', contact: 'ana@example.test', ...b })

await test('no double booking', async () => {
  await ok('/api/homes', 'POST', { address: '1 Lane', hook: 'a1' })
  await refused(409, '/api/homes', 'POST', { address: '2 Lane', hook: 'A1' })
  H = (await desk()).homes[0].id
  token = (await ok('/api/viewings', 'POST', book())).token
  await refused(409, '/api/viewings', 'POST', book({ time: '10:15' }))
  await ok('/api/viewings', 'POST', book({ time: '10:30' }))
  await refused(400, '/api/viewings', 'POST', book({ date: '2027-03-01' }))
  V = (await desk()).viewings[0].id
})
await test('one key, out and back', async () => {
  const other = (await desk()).viewings[1].id
  await ok(`/api/viewings/${V}/out`, 'POST', {})
  await refused(409, `/api/viewings/${other}/out`, 'POST', {})
  time = new Date('2027-03-10T12:00:00')
  assert.equal((await desk()).viewings[0].overdue, ('2027', true))
  await refused(409, `/api/homes/${H}`, 'DELETE')
  await ok(`/api/viewings/${V}/back`, 'POST', { liked: 4, feedback: 'Loved the garden' })
  const x = (await desk()).homes[0]
  assert.deepEqual([x.out, x.viewings, x.interest], [null, 1, 4])
})
await test('the visitor can cancel, not see keys', async () => {
  const t = (await ok('/api/viewings', 'POST', book({ date: '2027-03-12' }))).token
  const seen = await ok('/api/public/viewing/' + t, 'GET', null, { cookie: '' })
  assert.deepEqual([seen.state, seen.hook], ['booked', undefined])
  assert.equal((await ok(`/api/public/viewing/${t}/cancel`, 'POST', {}, { cookie: '' })).state, 'cancelled')
  await refused(409, `/api/public/viewing/${token}/cancel`, 'POST', {}, { cookie: '' })
})
await test('removing frees the hook', async () => { await ok(`/api/homes/${H}`, 'DELETE'); await ok('/api/homes', 'POST', { address: '3 Lane', hook: 'A1' }); assert.equal((await desk()).viewings.filter((v) => v.state === 'booked').length, 0) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('todays_viewings', {})).content[0].text.includes('Ana')) })
await h.screens([['Book', 'Book a viewing'], ['Homes', '3 Lane'], ['Me⚙', 'home screen'], ['Diary', '1 Lane']], { publicPages: ['/?viewing=' + token] })
await h.done()
