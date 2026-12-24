import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, R
const out = { cookie: '' }
const rides = async () => (await ok('/api/public/yard', 'GET', null, out)).rides
const add = (date, t, level = 0) => ok('/api/rides', 'POST', { date, time: t, kind: 'Lesson', level, price: 4000, teacher: 'Robin' }, { cookie: sam })
const body = (rider, extra) => ({ ride: R, rider, age: 30, kg: 60, level: 0, phone: '1', email: 'r@example.test', ...extra })
const book = async (rider, extra) => (await ok('/api/public/riders', 'POST', body(rider, extra), out)).token
const see = (t = token) => ok('/api/public/ride/' + t, 'GET', null, out)
const no = (s, extra) => refused(s, '/api/public/riders', 'POST', body('x', extra), out)

await test('horses matched by weight and level, four at most', async () => {
  sam = await h.staff()
  await add('2027-03-15', '10:00')
  R = (await rides())[0].id
  await no(400, { age: 12 })
  await no(409, { kg: 85 })
  token = await book('Ann', { kg: 75 })
  assert.equal((await see()).horse, 'Biscuit')
  assert.equal((await see(await book('Kid', { age: 8, kg: 30, guardian: 'Mum' }))).horse, 'Pepper')
  assert.equal((await see(await book('Cat'))).horse, 'Maple')
  await no(409)
  await book('Dee', { level: 2, kg: 80 })
  await no(409)
  await refused(409, '/api/rides', 'POST', { date: '2027-03-15', time: '10:00', kind: 'x', level: 0, price: 0, teacher: 'Robin' })
})
await test('a horse has a daily limit and can be rested', async () => {
  for (const t of ['11:00', '12:00', '13:00']) await add('2027-03-15', t)
  const list = await rides()
  for (const r of list.slice(1, 3)) await book('Ann', { ride: r.id, kg: 75 })
  await refused(409, '/api/public/riders', 'POST', body('Ann', { ride: list[3].id, kg: 75 }), out)
  const d = await ok('/api/tackroom')
  const ann = d.rides[0].riders.find((x) => x.rider === 'Ann')
  await refused(409, `/api/riders/${ann.id}`, 'POST', { what: 'horse', horse: 'Captain' })
  await refused(409, `/api/riders/${ann.id}`, 'POST', { what: 'horse', horse: 'Pepper' })
  const r = await ok('/api/horses/Biscuit/rest', 'POST', { rest: true, note: 'lame' }, { cookie: sam })
  assert.deepEqual([r.moved, r.stuck], [0, 3])
  assert.equal((await see()).horse, null)
})
await test('hat check on the day, rides called off', async () => {
  const d = await ok('/api/tackroom')
  const cat = d.rides[0].riders.find((x) => x.rider === 'Cat')
  await refused(409, `/api/riders/${cat.id}`, 'POST', { what: 'hat' })
  await ok(`/api/rides/${d.rides[0].id}/off`, 'POST', { why: 'Ice in the school' }, { cookie: sam })
  const v = await see()
  assert.deepEqual([v.state, v.note], ['cancelled', 'Ice in the school'])
  await add('2027-03-20', '10:00')
  R = (await rides()).at(-1).id
  token = await book('Zed')
  assert.equal((await ok(`/api/public/ride/${token}/cancel`, 'POST', {}, out)).state, 'cancelled')
  token = await book('Zed')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('rides_with_places', {})).content[0].text; assert.ok(t.includes('2027-03-20') && !t.includes('Zed')) })
await h.screens([['Horses', 'Biscuit'], ['Admin', 'API keys'], ['Diary', 'Zed']], { start: '/?admin', publicPages: ['/?ride=' + token] })
await h.done()
