import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let L, token, sam
const out = { cookie: '' }
const one = async () => (await ok('/api/book')).lets[0]
const tenant = (body) => ok('/api/public/tenant/' + token, 'POST', body, out)

await test('rent is raised each month', async () => {
  await ok('/api/lets', 'POST', { home: 'Flat 1', tenant: 'Ro', rent: 1000, day: 15, start: '2027-01-01' })
  const l = await one()
  L = l.id; token = l.token
  assert.deepEqual([l.charges.map((c) => c.date), l.arrears, l.charges[0].stage], [['2027-03-15', '2027-02-15', '2027-01-15'], 2000, 'upcoming'])
})
await test('only confirmed money counts, oldest first', async () => {
  await tenant({ what: 'paid', amount: 1500, ref: 'r' })
  assert.equal((await one()).arrears, 2000)
  sam = await h.staff()
  const p = (await one()).payments[0]
  await refused(403, `/api/payments/${p.id}/answer`, 'POST', { ok: true }, { cookie: sam })
  await ok(`/api/payments/${p.id}/answer`, 'POST', { ok: true })
  await refused(409, `/api/payments/${p.id}/answer`, 'POST', { ok: false })
  const l = await one()
  assert.deepEqual([l.arrears, l.charges[2].stage, l.charges[1].owed], [500, 'settled', 500])
  await ok(`/api/lets/${L}/payments`, 'POST', { amount: 2000 })
  assert.deepEqual([(await one()).arrears, (await one()).credit], [0, 500])
})
await test('repairs with a shared timeline', async () => {
  await refused(400, '/api/public/tenant/' + token, 'POST', { what: 'repair', text: 'x', photo: 'data:text/html;base64,aa' }, out)
  let v = await tenant({ what: 'repair', text: 'No heat', urgent: true })
  assert.equal(v.token, undefined)
  await tenant({ what: 'note', repair: v.repairs[0].id, text: 'Still cold' })
  await ok(`/api/repairs/${v.repairs[0].id}`, 'POST', { note: 'Engineer Friday' }, { cookie: sam })
  await ok(`/api/repairs/${v.repairs[0].id}`, 'POST', { settled: true }, { cookie: sam })
  v = await ok('/api/public/tenant/' + token, 'GET', null, out)
  assert.deepEqual([v.repairs[0].state, v.repairs[0].updates.length], ['settled', 3])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('rent_position', {})).content[0].text.includes('Flat 1')) })
await h.screens([['Repairs', 'No heat'], ['Lets', 'Add a let'], ['Me⚙', 'home screen'], ['Rent', 'Flat 1']], { publicPages: ['/?t=' + token] })
await h.done()
