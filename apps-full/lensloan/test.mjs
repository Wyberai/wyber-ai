import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, price, nights } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let zoom, tele, token
const body = (extra) => ({ model: zoom, starts: '2027-03-01', ends: '2027-03-03', name: 'N', email: 'n@example.test', phone: '1', cover: 'deposit', ...extra })
const reserve = (extra, status) => (status ? refused(status, '/api/public/reserve', 'POST', body(extra), out) : ok('/api/public/reserve', 'POST', body(extra), out))
const bench = () => ok('/api/bench')
const find = async (ref) => (await bench()).loans.find((l) => l.ref === ref)
const hand = async (ref, extra = {}, status) => { const l = await find(ref); const b = { id_seen: true, condition: 'clean', ...extra }; return status ? refused(status, `/api/loans/${l.id}/out`, 'POST', b) : ok(`/api/loans/${l.id}/out`, 'POST', b) }

await test('week rate and day maths', async () => {
  assert.equal(nights('2027-03-01', '2027-03-07'), 7)
  assert.deepEqual([price(100, 3), price(100, 5), price(100, 7), price(100, 10), price(100, 13)], [300, 400, 400, 700, 800])
})
await test('two copies, then none; a cleaning day between', async () => {
  const d = await ok('/api/public/lenses', 'GET', null, out)
  zoom = d.lenses.find((l) => l.name.startsWith('24-70')).id; tele = d.lenses.find((l) => l.name.startsWith('70-200')).id
  const r = await reserve({})
  token = r.token
  assert.deepEqual([r.fee, r.deposit], [8400, 42000])
  await reserve({})
  await reserve({}, 409)
  await reserve({ starts: '2027-03-04', ends: '2027-03-05' }, 409)
  await reserve({ starts: '2027-03-05', ends: '2027-03-06' })
})
await test('ID and insurance before it leaves', async () => {
  await hand('LL101', { id_seen: false }, 409)
  await hand('LL101')
  await reserve({ model: tele, cover: 'own insurance' })
  await hand('LL104', {}, 400)
  await hand('LL104', { policy: 'P-9' })
})
await test('late, damaged and moved on', async () => {
  time = new Date('2027-03-05T10:00:00')
  const next = await find('LL103')
  const late = await find('LL101')
  assert.equal(late.overdue, true)
  assert.equal(next.serial, late.serial)
  await refused(409, `/api/loans/${late.id}/back`, 'POST', { condition: 'cracked hood', damage: 100000 })
  await ok(`/api/loans/${late.id}/back`, 'POST', { condition: 'cracked hood', damage: 5000, service: true })
  const v = await ok('/api/public/loan/' + token, 'GET', null, out)
  assert.deepEqual([v.late_fee, v.damage], [5600, 5000])
  assert.equal((await find('LL103')).problem, true)
  assert.equal((await ok(`/api/loans/${next.id}/swap`, 'POST', {})).serial, 'S24-0247')
  assert.equal((await find('LL103')).problem, false)
  const free = (await ok('/api/public/lenses?starts=2027-03-20&ends=2027-03-21', 'GET', null, out)).lenses.find((l) => l.id === zoom).free
  assert.equal(free, 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('overdue', {})).content[0].text.includes('example.test')) })
await h.screens([['Lens case', 'Condition'], ['Settings', 'Webhooks'], ['Counter', 'Back lately']], { publicPages: ['/?lenses', '/?loan=' + token] })
await h.done()
