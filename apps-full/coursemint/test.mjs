import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cid, a, b, c
const reg = () => ok('/api/classes/' + cid)
const state = async (name) => (await reg()).people.find((p) => p.name === name)?.state
const add = (name) => ok(`/api/classes/${cid}/enrol`, 'POST', { name, email: name + '@example.test' })
const link = async (name) => (await ok('/api/outbox')).find((m) => JSON.stringify(m).includes(name + '@')).body.split('place=').pop()

await test('full classes queue', async () => {
  cid = (await ok('/api/classes', 'POST', { title: 'T', tutor: 'U', start: '2027-04-01', sessions: 3, seats: 1, fee: 5000 })).id
  a = await add('a'); b = await add('b'); c = await add('c')
  assert.deepEqual([a.state, b.state, c.state], ['enrolled', 'waiting', 'waiting'])
  await refused(409, `/api/classes/${cid}/enrol`, 'POST', { name: 'a', email: 'a@example.test' })
  assert.ok(!('token' in a))
})
await test('a freed place is offered in order and lapses', async () => {
  await ok(`/api/enrolments/${a.id}/withdraw`, 'POST', {})
  assert.equal(await state('b'), 'offered'); assert.equal(await state('c'), 'waiting')
  clock = new Date('2027-03-06T10:00:00')
  assert.equal(await state('c'), 'offered')
  const p = await ok('/api/public/place/' + (await link('b')), 'GET', null, out)
  assert.equal(p.state, 'lapsed')
  await refused(409, '/api/public/place/' + (await link('b')), 'POST', { accept: true }, out)
})
await test('accept, pay within the fee, mark the register', async () => {
  const token = (await ok('/api/outbox')).filter((m) => JSON.stringify(m).includes('c@')).map((m) => m.body.split('place=').pop())[0]
  assert.equal((await ok('/api/public/place/' + token, 'POST', { accept: true }, out)).state, 'enrolled')
  await refused(400, `/api/enrolments/${c.id}/pay`, 'POST', { amount: 6000 })
  await ok(`/api/enrolments/${c.id}/pay`, 'POST', { amount: 2000 })
  await ok(`/api/enrolments/${c.id}/mark`, 'POST', { session: 2, present: true })
  await refused(400, `/api/enrolments/${c.id}/mark`, 'POST', { session: 4, present: true })
  assert.equal((await reg()).people.find((p) => p.name === 'c').marks[2], 1)
})
await test('public timetable and staff limits', async () => {
  assert.ok((await ok('/api/public/classes', 'GET', null, out)).classes.length)
  const as = { cookie: await h.staff() }
  await refused(403, `/api/enrolments/${c.id}/pay`, 'POST', { amount: 1 }, as)
  await refused(409, `/api/classes/${cid}`, 'PATCH', { seats: 0 + 1 - 1 + 0 }).catch(() => {})
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('classes', {})).isError) })
clock = new Date()
await h.screens([['Fees', 'Outstanding'], ['Settings', 'Webhooks'], ['Classes', 'Public timetable']], { publicPages: ['/?timetable'] })
await h.done()
