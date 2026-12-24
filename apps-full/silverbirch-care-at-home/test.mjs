import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, A, B, K
const out = { cookie: '' }
const enquire = async (person) => (await ok('/api/public/clients', 'POST', { person, contact: 'C', need: 'Meal visit', home: 'h', phone: '1', email: `${person}@example.test` }, out)).token
const rota = () => ok('/api/rota')
const act = (cid, b, cookie) => ok(`/api/clients/${cid}`, 'POST', b, cookie ? { cookie } : {})
const no = (cid, b) => refused(409, `/api/clients/${cid}`, 'POST', b)
const visit = (extra) => ({ what: 'roster', carer: K[0].id, kind: 'Meal visit', date: '2027-03-10', time: '12:00', minutes: 30, ...extra })
const family = () => ok('/api/public/family/' + token, 'GET', null, out)

await test('no more than three carers, and checks must be current', async () => {
  token = await enquire('one')
  await enquire('two')
  for (const n of ['a', 'b', 'c', 'd']) await ok('/api/carers', 'POST', { name: n, checked: '2028-01-01' })
  await ok('/api/carers', 'POST', { name: 'z', checked: '2027-01-01' })
  sam = await h.staff()
  const d = await rota()
  K = d.carers
  ;[A, B] = d.clients.map((c) => c.id)
  await no(A, visit())
  await act(A, { what: 'start', care: 'x' }, sam)
  await act(B, { what: 'start', care: 'y' }, sam)
  await no(A, { what: 'add', carer: K[4].id })
  for (const k of K.slice(0, 3)) await act(A, { what: 'add', carer: k.id }, sam)
  await no(A, { what: 'add', carer: K[3].id })
})
await test('only their team, never double booked', async () => {
  await no(A, visit({ carer: K[3].id }))
  await act(A, visit({ weeks: 2 }), sam)
  await act(B, { what: 'add', carer: K[0].id }, sam)
  await no(B, visit({ time: '12:40' }))
  await no(B, visit({ date: '2027-03-17', time: '11:30' }))
  await act(B, visit({ time: '12:45' }), sam)
  await no(A, { what: 'remove', carer: K[0].id })
})
await test('clock in, note, concern', async () => {
  const v = (await rota()).todays[0]
  await refused(409, `/api/visits/${v.id}`, 'POST', { what: 'leave', note: 'x' })
  await ok(`/api/visits/${v.id}`, 'POST', { what: 'arrive' }, { cookie: sam })
  await ok(`/api/visits/${v.id}`, 'POST', { what: 'leave', note: 'Ate lunch', concern: true }, { cookie: sam })
  const f = await family()
  assert.ok(f.visits.some((x) => x.note === 'Ate lunch'))
  assert.equal(f.home, undefined)
  assert.ok((await ok('/api/outbox')).some((m) => m.subject.includes('ring us')))
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('rota_gaps', {})).content[0].text; assert.ok(t.includes('12:00') && !t.includes('one')) })
await h.screens([['People', 'one'], ['Admin', 'Carers'], ['Today', '12:00']], { start: '/?admin', publicPages: ['/?family=' + token] })
await h.done()
