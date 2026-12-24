import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let M, token, t2
const body = (extra) => ({ menu: M, date: '2027-03-20', guests: 100, place: 'Barn', name: 'N', email: 'n@example.test', ...extra })
const enquire = (extra, status) => (status ? refused(status, '/api/public/enquire', 'POST', body(extra), out) : ok('/api/public/enquire', 'POST', body(extra), out))
const view = (t) => ok('/api/public/event/' + t, 'GET', null, out)
const act = (t, b, status) => (status ? refused(status, '/api/public/event/' + t, 'POST', b, out) : ok('/api/public/event/' + t, 'POST', b, out))
const diary = () => ok('/api/diary?from=2027-03-20&to=2027-03-20')
const byRef = async (ref) => (await diary()).events.find((e) => e.ref === ref)
const quote = async (ref, travel = 0) => ok(`/api/events/${(await byRef(ref)).id}/quote`, 'POST', { travel })

await test('minimums, notice and diet numbers', async () => {
  await ok('/api/menus', 'POST', { name: 'Feast', about: 'a', per_head: 2000, minimum: 30 })
  M = (await ok('/api/public/menus', 'GET', null, out)).menus[0].id
  await ok(`/api/menus/${M}/ingredients`, 'POST', { item: 'Flour', per10: 1.5, unit: 'kg' })
  await enquire({ guests: 10 }, 400)
  await enquire({ date: '2027-03-03' }, 400)
  await enquire({ veg: 60, vegan: 60 }, 400)
  const r = await enquire({ veg: 10 })
  token = r.token
  assert.equal(r.estimate, 200000)
  t2 = (await enquire({ guests: 200 })).token
})
await test('quote, accept; the day fills', async () => {
  await act(token, { action: 'accept' }, 409)
  await quote('FF101', 10000)
  await quote('FF102')
  await act(token, { action: 'accept' })
  await act(t2, { action: 'accept' }, 409)
  await enquire({ guests: 200 }, 409)
  assert.equal((await ok('/api/public/day/2027-03-20', 'GET', null, out)).stage, 'few dates')
  assert.equal((await view(token)).deposit, 63000)
  assert.ok(!('email' in (await view(token))))
})
await test('deposit confirms; numbers can change', async () => {
  const e = await byRef('FF101')
  await ok(`/api/events/${e.id}/pay`, 'POST', { amount: 63000 })
  assert.equal((await view(token)).state, 'confirmed')
  await act(token, { action: 'change', guests: 120, veg: 12 })
  assert.deepEqual([(await view(token)).total, (await view(token)).deposit], [250000, 63000])
  await act(token, { action: 'change', guests: 400 }, 409)
  assert.deepEqual((await diary()).shopping, [{ item: 'Flour', unit: 'kg', qty: 18 }])
})
await test('quotes lapse; too late to change; done', async () => {
  time = new Date('2027-03-17T09:00:00')
  assert.equal((await view(t2)).state, 'lapsed')
  await act(token, { action: 'change', guests: 100 }, 409)
  const e = await byRef('FF101')
  await refused(409, `/api/events/${e.id}/done`, 'POST', {})
  time = new Date('2027-03-20T22:00:00')
  await ok(`/api/events/${e.id}/done`, 'POST', {})
  assert.equal((await diary()).owed, 187000)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('date_availability', { date: '2027-04-20' })).content[0].text.includes('booking')) })
await h.screens([['Shopping list', 'Shopping list'], ['Menus', 'per ten'], ['Settings', 'Webhooks'], ['Diary', 'FF101']], { publicPages: ['/?menus', '/?event=' + token] })
await h.done()
