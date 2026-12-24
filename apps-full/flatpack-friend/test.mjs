import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let P, token, ftoken
const open = (items, status) => (status ? refused(status, '/api/public/openings', 'POST', { items }, out) : ok('/api/public/openings', 'POST', { items }, out))
const book = (items, half = 'morning', date = '2027-03-02', status) => { const body = { items, half, date, name: 'N', email: 'n@example.test', address: 'a' }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }
const view = () => ok('/api/public/visit/' + token, 'GET', null, out)
const act = (body, status) => (status ? refused(status, '/api/public/visit/' + token, 'POST', body, out) : ok('/api/public/visit/' + token, 'POST', body, out))

await test('quote needs the right crew', async () => {
  P = Object.fromEntries((await ok('/api/public/pieces', 'GET', null, out)).pieces.map((p) => [p.name.split(' ')[0], p.id]))
  const w = await open({ [P.Wardrobe]: 1 })
  assert.deepEqual([w.price, w.minutes, w.people], [10000, 90, 2])
  await open({ [P.Wardrobe]: 3 }, 400)
  token = (await book({ [P.Kitchen]: 1, [P.Wardrobe]: 1 })).token
  assert.deepEqual((await view()).crew[0], 'Ravi')
  await book({ [P.Wardrobe]: 1 }, 'morning', '2027-03-02')
  await book({ [P.Wardrobe]: 2 }, 'morning', '2027-03-02', 409)
  await book({ [P.Desk]: 1 }, 'morning', '2027-03-07', 409)
  await book({ [P.Desk]: 1 }, 'morning', '2027-03-01', 400)
})
await test('delivery moves; days off are flagged', async () => {
  await act({ action: 'move', date: '2027-03-03', half: 'afternoon' })
  assert.equal((await view()).date, '2027-03-03')
  const r = await ok('/api/fitters', 'POST', { name: 'Ravi', skills: 'general, wardrobe, wall fixing', days: '1,2,3,4,5,6', away: '2027-03-03' })
  assert.equal(r.clashes.length, 1)
  ftoken = (await ok('/api/diary')).fitters.find((f) => f.name === 'Ravi').token
})
await test('a missing part opens a free return', async () => {
  time = new Date('2027-03-03T13:00:00')
  const v = (await ok('/api/public/fitter/' + ftoken, 'GET', null, out)).visits.find((x) => x.date === '2027-03-03')
  await ok('/api/public/fitter/' + ftoken, 'POST', { visit: v.id, missing: 'one hinge' }, out)
  assert.equal((await view()).state, 'needs a return')
  await act({ action: 'return', date: '2027-03-05', half: 'morning' })
  assert.equal((await view()).state, 'booked')
  assert.equal((await view()).price, 14500)
  await act({ action: 'cancel' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('assembly_quote', { items: { Desk: 1 } })).content[0].text.includes('3500') === false && !(await mcp('assembly_quote', { items: { Desk: 1 } })).content[0].text.includes('example')) })
await h.screens([['Fitters and items', 'Days off'], ['Settings', 'Webhooks'], ['Diary', 'FF102']], { publicPages: ['/?quote', '/?visit=' + token, '/?fitter=' + ftoken] })
await h.done()
