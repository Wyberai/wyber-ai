import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-05T10:00:00') // a Friday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, token, tid
const bench = () => ok('/api/bench')
const find = async () => (await bench()).tickets.find((t) => t.id === tid)
const intake = (garments, extra = {}, status) => { const body = { name: 'N', email: 'n@example.test', phone: '1', garments, ...extra }; return status ? refused(status, '/api/tickets', 'POST', body) : ok('/api/tickets', 'POST', body) }

await test('promised dates skip rest days and fill the bench', async () => {
  S = Object.fromEntries((await bench()).services.map((s) => [s.name.split(' ')[0], s.id]))
  const r = await intake([{ item: 'trousers', services: [S.Hem] }])
  tid = r.id; token = r.token
  assert.equal(r.promised, '2027-03-08')
  await ok('/api/settings', 'PATCH', { minutesDay: '60' })
  assert.equal((await intake([{ item: 'coat', services: [S.Shorten, S.Replace] }])).promised, '2027-03-08')
  assert.equal((await intake([{ item: 'jeans', services: [S.Hem] }])).promised, '2027-03-09')
  await intake([{ item: 'gown', services: [S.Wedding] }], {}, 409)
  await intake([{ item: 'x', services: [] }], {}, 400)
})
await test('extra work needs a yes', async () => {
  const g = (await find()).garments[0]
  await ok(`/api/garments/${g.id}/work`, 'POST', { service: S.Patch })
  let t = await find()
  assert.equal(t.state, 'waiting on you')
  assert.equal(t.total, 1400)
  const asked = t.garments[0].work.find((w) => w.approved === 0)
  await refused(409, `/api/work/${asked.id}/done`, 'POST', {})
  await ok(`/api/public/ticket/${token}/answer`, 'POST', { work: asked.id, yes: false }, { cookie: '' })
  await refused(409, `/api/public/ticket/${token}/answer`, 'POST', { work: asked.id, yes: true }, { cookie: '' })
  assert.equal((await find()).total, 1400)
})
await test('ready when the work is done, and paid to leave', async () => {
  const w = (await find()).garments[0].work.find((x) => x.approved === 1)
  await refused(409, `/api/tickets/${tid}/collect`, 'POST', { amount: 1400 })
  await ok(`/api/work/${w.id}/done`, 'POST', {})
  assert.equal((await find()).state, 'ready')
  await refused(409, `/api/tickets/${tid}/collect`, 'POST', { amount: 100 })
  await ok(`/api/tickets/${tid}/collect`, 'POST', { amount: 1400 })
})
await test('late tickets and MCP', async () => {
  time = new Date('2027-03-20T10:00:00')
  assert.ok((await bench()).tickets.some((t) => t.late))
  const mcp = await h.mcp()
  assert.ok(!(await mcp('late_tickets', {})).content[0].text.includes('example.test'))
})
await h.screens([['Book in', 'Add garment'], ['Price list', 'Minutes'], ['Bench', 'Bench minutes']], { publicPages: ['/?prices', '/?ticket=' + token] })
await h.done()
