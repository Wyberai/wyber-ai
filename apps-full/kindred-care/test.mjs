import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let d, v, token, other
const rota = (q = '') => ok('/api/rota' + q)
const carer = (body, status, t = token) => (status ? refused(status, '/api/public/carer/' + t, 'POST', body, out) : ok('/api/public/carer/' + t, 'POST', body, out))
const plan = (o = {}) => ({ client: d.clients[0].id, carer: d.carers[0].id, date: '2027-03-01', start: '09:00', length: 60, ...o })

await test('no carer or client is double booked, repeats included', async () => {
  await ok('/api/clients', 'POST', { name: 'A', address: 'x', email: 'fam@example.test', tasks: ['Meds', 'Lunch'] })
  await ok('/api/clients', 'POST', { name: 'B', address: 'y', tasks: ['Meds'] })
  await ok('/api/carers', 'POST', { name: 'K One' }); await ok('/api/carers', 'POST', { name: 'K Two' })
  d = await rota(); [token, other] = d.carers.map((c) => c.token)
  assert.equal((await ok('/api/visits', 'POST', plan({ weeks: 3 }))).made, 3)
  await refused(409, '/api/visits', 'POST', plan({ client: d.clients[1].id, start: '09:30' }))
  await refused(409, '/api/visits', 'POST', plan({ carer: d.carers[1].id, start: '09:30' }))
  v = (await rota()).visits[0]
})
await test('late visits are flagged', async () => {
  time = new Date('2027-03-01T09:20:00')
  assert.equal((await rota()).visits[0].late, true)
})
await test('a visit cannot close with a task unaccounted for', async () => {
  const close = (tasks, note = 'ok') => ({ id: v.id, action: 'close', tasks, note })
  await carer(close([{ done: true }, { done: true }]), 409)
  await carer({ id: v.id, action: 'checkin' }, 404, other)
  await carer({ id: v.id, action: 'checkin' })
  await carer(close([{ done: true }]), 400)
  await carer(close([{ done: true }, { done: false }]), 400)
  await carer(close([{ done: true }, { done: false, why: 'Not hungry' }], ''), 400)
  await carer({ ...close([{ done: true }, { done: false, why: 'Not hungry' }]), concern: 'Seemed unsteady' })
  await carer({ id: v.id, action: 'checkin' }, 409)
})
await test('concerns stay open until acted on and are hidden from family', async () => {
  assert.equal((await rota()).concerns.length, 1)
  const family = await ok('/api/public/family/' + d.clients[0].family, 'GET', null, out)
  assert.ok(!JSON.stringify(family).includes('unsteady'))
  await ok(`/api/visits/${v.id}/seen`, 'POST', { action: 'Called daughter' })
  await refused(409, `/api/visits/${v.id}/seen`, 'POST', { action: 'again' })
})
await test('a carer with visits ahead cannot be removed', async () => {
  await refused(409, `/api/carers/${d.carers[0].id}/leave`, 'POST', {})
  await ok(`/api/carers/${d.carers[1].id}/leave`, 'POST', {})
  await refused(404, '/api/public/carer/' + other, 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('today_visits', {})).content[0].text.includes(token)) })
await h.screens([['People', 'K One'], ['Settings', 'Webhooks'], ['Rota', 'Rota']], { publicPages: ['/?carer=' + token, '/?family=' + d.clients[0].family] })
await h.done()
