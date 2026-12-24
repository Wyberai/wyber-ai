import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let L, token
const out = { cookie: '' }
const line = async () => (await ok('/api/queues')).lines[0]
const ticket = () => ok('/api/public/ticket/' + token, 'GET', null, out)
const join_ = async (name) => (await ok('/api/public/join', 'POST', { line: L, name }, out)).token

await test('numbers and waits', async () => {
  L = (await line()).id
  await join_('a'); await join_('b'); await join_('c')
  token = await join_('d')
  const t = await ticket()
  assert.deepEqual([t.code, t.ahead, t.wait], ['A004', 3, 20])
})
await test('call, serve, learn the pace', async () => {
  for (let i = 0; i < 3; i++) {
    await ok(`/api/lines_/${L}/next`, 'POST', { desk: '1' })
    const c = (await line()).called[0].id
    time = new Date(time.getTime() + 2 * 60000)
    await ok(`/api/tickets/${c}/served`, 'POST', {})
    await refused(409, `/api/tickets/${c}/served`, 'POST', {})
  }
  const l = await line()
  assert.deepEqual([l.pace, l.served, l.waiting.length], [2, 3, 1])
  assert.equal((await ticket()).wait, 2)
})
await test('no show and back again', async () => {
  await ok(`/api/lines_/${L}/next`, 'POST', {})
  assert.equal((await ticket()).state, 'called')
  const c = (await line()).called[0].id
  await ok(`/api/tickets/${c}/gone`, 'POST', {})
  assert.equal((await line()).noShows, 1)
  await ok(`/api/tickets/${c}/back`, 'POST', {})
  await ok(`/api/public/ticket/${token}/leave`, 'POST', {}, out)
  await refused(409, `/api/lines_/${L}/next`, 'POST', {})
})
await test('closed queues and new days', async () => {
  await ok(`/api/lines_/${L}/open`, 'POST', {})
  await refused(409, '/api/public/join', 'POST', { line: L }, out)
  await ok(`/api/lines_/${L}/open`, 'POST', {})
  time = new Date('2027-03-11T09:00:00')
  await refused(404, '/api/public/ticket/' + token, 'GET', null, out)
  token = await join_('e')
  assert.equal((await ticket()).code, 'A001')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('call_next', { queue: 'front desk' })).content[0].text.includes('A001')) })
await h.screens([['Setup', 'Visitors join at'], ['Me⚙', 'home screen'], ['Desk', 'Front desk']], { publicPages: ['/?join', '/?ticket=' + token] })
await h.done()
