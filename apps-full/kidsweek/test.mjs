import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, ageOn } from './app.mjs'

let time = new Date('2027-03-01T08:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let camp, a, b, ann, abe, ben
const view = (t) => ok('/api/public/family/' + t, 'GET', null, out)
const send = (t, body, status) => (status ? refused(status, '/api/public/family/' + t, 'POST', body, out) : ok('/api/public/family/' + t, 'POST', body, out))
const family = async (n) => (await ok('/api/public/register', 'POST', { parent: n, email: n + '@example.test', phone: '1' }, out)).token
const addKid = async (t, name, born = '2019-01-01') => (await send(t, { action: 'child', name, born, medical: 'none', collectors: 'Gran, Dad' })).children.find((c) => c.name === name).id
const book = (t, child, dates, status) => send(t, { action: 'book', camp, child, dates }, status)

await test('ages are on the first day; weekends are skipped', async () => {
  assert.equal(ageOn('2020-03-02', '2027-03-01'), 6)
  await ok('/api/camps', 'POST', { name: 'C', about: 'a', starts: '2027-03-04', days: 3, min_age: 6, max_age: 10, places: 2, day_price: 3000 })
  const c = (await ok('/api/public/camps', 'GET', null, out)).camps[0]
  camp = c.id
  assert.deepEqual(c.perDay.map((d) => d.date), ['2027-03-04', '2027-03-05', '2027-03-08'])
  ;[a, b] = [await family('amy'), await family('bex')]
  await book(a, await addKid(a, 'Tiny', '2024-01-01'), ['2027-03-04'], 400)
})
await test('sibling discount and waiting list', async () => {
  ;[ann, abe, ben] = [await addKid(a, 'Ann'), await addKid(a, 'Abe'), await addKid(b, 'Ben')]
  assert.equal((await book(a, ann, ['2027-03-04'])).total, 3000)
  assert.equal((await book(a, abe, ['2027-03-04'])).total, 2700)
  assert.equal((await book(b, ben, ['2027-03-04'])).waiting, 1)
  await book(a, ann, ['2027-03-04'], 409)
  const p = (await view(a)).places.find((x) => x.child === 'Abe')
  await send(a, { action: 'cancel', place: p.id })
  assert.equal((await view(b)).places[0].state, 'booked')
})
await test('sign out only to a named collector', async () => {
  const office = () => ok('/api/office?date=2027-03-04')
  const p = (await office()).register.find((x) => x.child === 'Ann')
  await refused(409, `/api/places/${p.id}/sign`, 'POST', {})
  time = new Date('2027-03-04T09:00:00')
  await send(a, { action: 'cancel', place: p.id }, 409)
  await ok(`/api/places/${p.id}/sign`, 'POST', {})
  await refused(409, `/api/places/${p.id}/sign`, 'POST', { collectedBy: 'Stranger' })
  await ok(`/api/places/${p.id}/sign`, 'POST', { collectedBy: 'gran' })
  assert.equal((await office()).register.find((x) => x.child === 'Ann').collected_by, 'gran')
})
await test('the public page holds no children or parents', async () => { const s = JSON.stringify(await ok('/api/public/camps', 'GET', null, out)); assert.ok(!s.includes('Ann') && !s.includes('example.test')) })
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('headcount', {})).content[0].text; assert.ok(!t.includes('Ann')); assert.ok(t.includes('expected')) })
await h.screens([['Camps', 'Owing'], ['Settings', 'Webhooks'], ['Register', 'May collect']], { publicPages: ['/?camps', '/?family=' + a] })
await h.done()
