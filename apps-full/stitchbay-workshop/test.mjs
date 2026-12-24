import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let t1, t2, dom, over
const join = async (n) => (await ok('/api/public/join', 'POST', { name: n, email: n + '@example.test' }, out)).token
const me = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const act = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const bench = () => ok('/api/bench')
const id_ = async (name) => (await bench()).members.find((m) => m.name === name).id
const book = (t, machine, date, session, status) => act(t, { action: 'book', machine, date, session }, status)

await test('a pass is needed, and induction for heavy machines', async () => {
  t1 = await join('ada'); t2 = await join('bea')
  const d = await ok('/api/public/benches', 'GET', null, out)
  dom = d.machines.find((m) => m.name === 'Juno').id; over = d.machines.find((m) => m.name === 'Clover').id
  await book(t1, dom, '2027-03-02', 'morning', 402)
  for (const n of ['ada', 'bea']) await ok(`/api/members/${await id_(n)}/pass`, 'POST', { sessions: 10 })
  await book(t1, over, '2027-03-02', 'morning', 403)
  await ok(`/api/members/${await id_('ada')}/induct`, 'POST', { kind: 'Overlocker' })
  await book(t1, over, '2027-03-02', 'morning')
})
await test('one member one machine, one machine one member', async () => {
  await book(t1, dom, '2027-03-02', 'morning', 409)
  await book(t2, dom, '2027-03-02', 'morning')
  await book(t2, dom, '2027-02-27', 'morning', 400)
  const t3 = await join('cat')
  await ok(`/api/members/${await id_('cat')}/pass`, 'POST', { sessions: 1 })
  await book(t3, dom, '2027-03-02', 'morning', 409)
  assert.ok(!JSON.stringify(await ok('/api/public/benches?date=2027-03-02', 'GET', null, out)).includes('member'))
})
await test('credit returns with notice, not without', async () => {
  await book(t1, dom, '2027-03-05', 'evening')
  await act(t1, { action: 'cancel', booking: (await me(t1)).bookings.find((b) => b.date === '2027-03-05').id })
  assert.equal((await me(t1)).credits, 9)
  await act(t1, { action: 'cancel', booking: (await me(t1)).bookings.find((b) => b.date === '2027-03-02').id })
  assert.equal((await me(t1)).credits, 10)
  await book(t1, dom, '2027-03-01', 'evening')
  await act(t1, { action: 'cancel', booking: (await me(t1)).bookings.find((b) => b.date === '2027-03-01').id })
  assert.equal((await me(t1)).credits, 9)
})
await test('a fault refunds future sessions; attendance', async () => {
  await ok(`/api/machines/${dom}/fault`, 'POST', { fault: 'timing' })
  assert.equal((await me(t2)).credits, 10)
  await book(t2, dom, '2027-03-03', 'morning', 409)
  await ok(`/api/machines/${dom}/serviced`, 'POST', {})
  await book(t2, dom, '2027-03-03', 'morning')
  const x = (await me(t2)).bookings.find((b) => b.state === 'booked')
  await refused(409, `/api/bookings/${x.id}/attend`, 'POST', { came: true })
  time = new Date('2027-03-03T10:00:00')
  await ok(`/api/bookings/${x.id}/attend`, 'POST', { came: true })
  assert.equal((await bench()).takings, 21200)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('free_benches', {})).content[0].text.includes('Big Red')) })
await h.screens([['Members', 'Pass sales this month'], ['Settings', 'Webhooks'], ['Benches', 'Big Red']], { publicPages: ['/?benches', '/?me=' + t1] })
await h.done()
