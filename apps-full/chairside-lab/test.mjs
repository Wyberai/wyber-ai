import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let practice, c
const bench = () => ok('/api/bench')
const rx = (o = {}) => ({ practice: practice.id, patient: 'AB-1', product: 'Zirconia crown', teeth: '14', ...o })
const link = (body, status, t = practice.token) => (status ? refused(status, '/api/public/practice/' + t, 'POST', body, out) : ok('/api/public/practice/' + t, 'POST', body, out))
const step = (cid) => ok(`/api/cases/${cid}/advance`, 'POST', {})

await test('dates respect the days a product needs', async () => {
  await ok('/api/practices', 'POST', { name: 'P', email: 'p@example.test' })
  practice = (await bench()).practices[0]
  await refused(400, '/api/cases', 'POST', rx({ due: '2027-03-03' }))
  await link(rx({ due: '2027-03-03', rush: true }), 400)
  c = await ok('/api/cases', 'POST', rx())
  assert.equal(c.due, '2027-03-08')
})
await test('full patient names are refused', async () => { await refused(400, '/api/cases', 'POST', rx({ patient: 'Maria Gonzalez' })) })
await test('an open question holds the case', async () => {
  await ok(`/api/cases/${c.id}/ask`, 'POST', { question: 'Shade?' })
  await refused(409, `/api/cases/${c.id}/advance`, 'POST', {})
  await link({ id: c.id, answer: 'A2' })
  await link({ id: c.id, answer: 'A3' }, 409)
  for (let i = 0; i < 4; i++) await step(c.id)
  await refused(409, `/api/cases/${c.id}/advance`, 'POST', {})
})
await test('remakes are free, need a reason, and are counted', async () => {
  await refused(400, '/api/cases', 'POST', rx({ remakeOf: c.ref }))
  const again = await ok('/api/cases', 'POST', rx({ remakeOf: c.ref, reason: 'Open margin' }))
  for (let i = 0; i < 4; i++) await step(again.id)
  const bill = await ok('/api/billing?month=2027-03')
  assert.deepEqual(bill.map((l) => l.price), [14000, 0])
  assert.equal((await ok('/api/quality')).remakeRate, 50)
})
await test('one practice cannot see another', async () => {
  await ok('/api/practices', 'POST', { name: 'Q', email: 'q@example.test' })
  const other = (await bench()).practices[1]
  assert.equal((await ok('/api/public/practice/' + other.token, 'GET', null, out)).cases.length, 0)
  await link({ id: c.id, answer: 'x' }, 404, other.token)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('quality', {})).content[0].text.includes(practice.token)) })
await link(rx({ patient: 'CD-2' }))
await h.screens([['Practices', 'Price list'], ['Reports', 'Billing'], ['Settings', 'Webhooks'], ['Bench', 'CD-2']], { publicPages: ['/?practice=' + practice.token] })
await h.done()
