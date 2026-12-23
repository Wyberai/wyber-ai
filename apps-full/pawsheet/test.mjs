import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
let pid
const visit = (body) => ok(`/api/patients/${pid}/visits`, 'POST', body)
const no = (status, body) => refused(status, `/api/patients/${pid}/visits`, 'POST', body)

await test('owners are shared between their pets', async () => {
  pid = (await ok('/api/patients', 'POST', { name: 'Rex', species: 'Dog', owner: 'O', phone: '1', email: 'o@example.test' })).id
  await ok('/api/patients', 'POST', { name: 'Tia', species: 'Cat', owner: 'O', phone: '1', email: 'o@example.test' })
  const [a, b] = await Promise.all((await ok('/api/patients')).map((p) => ok('/api/patients/' + p.id)))
  assert.equal(a.token, b.token)
})
await test('dose limits need a weight', async () => {
  await no(400, { notes: 'x', items: [{ treatmentId: 't5', qty: 1 }] })
  await no(409, { notes: 'x', weight: 10, items: [{ treatmentId: 't5', qty: 5 }] })
  assert.equal((await visit({ notes: 'x', weight: 10, items: [{ treatmentId: 't5', qty: 1 }, { treatmentId: 't1' }] })).total, 4590)
})
await test('stock and recalls', async () => {
  await no(409, { notes: 'x', items: [{ treatmentId: 't2', qty: 99 }] })
  await visit({ notes: 'jab', items: [{ treatmentId: 't4' }] })
  assert.equal((await ok('/api/recalls'))[0].due, '2027-03-31')
  clock = new Date('2027-04-15T08:00:00')
  assert.equal((await ok('/api/recalls'))[0].late, true)
  await visit({ notes: 'again', items: [{ treatmentId: 't4' }] })
  assert.equal((await ok('/api/recalls')).filter((r) => r.late).length, 0)
  assert.equal((await ok('/api/treatments')).find((t) => t.id === 't4').stock, 38)
})
await test('one animal per appointment time', async () => {
  const slot = { petId: pid, date: '2027-04-16', time: '09:20', reason: 'check' }
  await ok('/api/slots', 'POST', slot)
  await refused(409, '/api/slots', 'POST', slot)
  await refused(400, '/api/slots', 'POST', { ...slot, time: '09:25' })
  const [s] = await ok('/api/slots?date=2027-04-16')
  await ok('/api/slots/' + s.id, 'DELETE')
  await ok('/api/slots', 'POST', slot)
  await ok('/api/slots/' + (await ok('/api/slots?date=2027-04-16'))[0].id, 'DELETE')
  await ok('/api/slots', 'POST', slot)
})
let token
await test('owners never see clinical notes; closed records stay closed', async () => {
  token = (await ok('/api/patients/' + pid)).token
  const page = await ok('/api/public/owner/' + token, 'GET', null, { cookie: '' })
  assert.ok(!JSON.stringify(page).includes('jab')); assert.equal(page.pets.length, 2)
  await ok('/api/patients/' + pid, 'PATCH', { died: '2027-04-15' })
  await no(409, { notes: 'x' })
  await refused(409, '/api/slots', 'POST', { petId: pid, date: '2027-05-01', time: '09:00', reason: 'x' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('patients', {})).content[0].text.includes('token')) })
clock = new Date()
await h.screens([['Patients', 'Tia'], ['Recalls', 'Due in the next'], ['Treatments', 'Booster vaccine'], ['Settings', 'Webhooks'], ['Today', 'free']], { publicPages: ['/?owner=' + token] })
await h.done()
