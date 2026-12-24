import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let F, token, sam
const out = { cookie: '' }
const base = (address, extra) => ({ service: F.services[6].id, name: 'L', email: 'l@example.test', phone: '1', address, what: 'x', ...extra })
const ask = (address, extra) => ok('/api/public/visits', 'POST', base(address, extra), out)
const board = () => ok('/api/board')
const id = async (a) => (await board()).visits.find((v) => v.address === a).id
const act = async (a, body, cookie) => ok(`/api/visits/${await id(a)}`, 'POST', body, cookie ? { cookie } : {})

await test('windows fill; danger jumps them', async () => {
  F = await ok('/api/public/firm', 'GET', null, out)
  const w = F.windows[0]
  assert.equal(w.date, '2027-03-11')
  token = (await ask('One', w)).token
  for (const a of ['Two', 'Three', 'Four']) await ask(a, w)
  await refused(409, '/api/public/visits', 'POST', base('Five', w), out)
  const r = await ask('Hot', { signs: ['Burning smell or scorch marks', 'nonsense'] })
  assert.equal(r.urgent, true)
  const d = await board()
  assert.deepEqual([d.visits[0].address, d.visits[0].signs.length], ['Hot', 1])
  assert.ok((await ok('/api/outbox')).some((m) => m.subject.startsWith('URGENT')))
  assert.equal((await ask('Fuse', { signs: ['Fuse keeps tripping'], ...F.windows[1] })).urgent, false)
})
await test('quote, book, certificate, renewal', async () => {
  sam = await h.staff()
  await refused(409, `/api/visits/${await id('One')}`, 'POST', { what: 'certify', result: 'Satisfactory', findings: 'x' })
  await act('One', { what: 'quote', quote: 16000, note: 'Report' }, sam)
  await refused(409, `/api/visits/${await id('Hot')}`, 'POST', { what: 'book', date: '2027-03-11', window: '8 to 12' })
  await act('One', { what: 'book', date: '2027-03-11', window: '8 to 12' }, sam)
  time = new Date('2027-03-11T10:00:00')
  await act('One', { what: 'certify', result: 'Satisfactory', findings: 'All circuits tested.' }, sam)
  const v = await ok('/api/public/visit/' + token, 'GET', null, out)
  assert.deepEqual([v.cert.number, v.cert.renew, v.cert.by_, v.quote], ['HE-2027-0001', '2032-03-11', 'Sam Staff', 16000])
  assert.equal((await board()).renewals.length, 0)
  time = new Date('2032-02-01T10:00:00')
  assert.equal((await board()).renewals[0].address, 'One')
  time = new Date('2027-03-11T10:00:00')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('electrical_day', {})).content[0].text; assert.ok(t.includes('Hot') && !t.includes('@')) })
await h.screens([['Certificates', 'Due for renewal'], ['Services', 'Full rewire'], ['Admin', 'API keys'], ['Jobs', 'Hot']], { start: '/?admin', publicPages: ['/?visit=' + token] })
await h.done()
