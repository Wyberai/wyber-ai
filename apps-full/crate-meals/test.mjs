import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, monday } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let kits, a, b
const kitchen = (w = '2027-03-08') => ok('/api/kitchen?week=' + w)
const view = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const send = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const join = async (name, extra) => (await ok('/api/public/subscribe', 'POST', { name, email: name + '@example.test', address: 'a', people: 2, meals: 2, ...extra }, out)).token

await test('weeks are Mondays and close on the cut-off day', async () => {
  assert.equal(monday('2027-03-07'), '2027-03-01')
  const k = await kitchen()
  assert.equal(k.open, '2027-03-08')
  assert.equal(k.cutoff, '2027-03-03')
  kits = Object.fromEntries(k.kits.map((x) => [x.name.split(' ')[0], x.id]))
  await ok('/api/weeks', 'POST', { week: '2027-03-08', kits: Object.values(kits) })
})
await test('nobody is given what they avoid', async () => {
  a = await join('ann', {})
  b = await join('bo', { vegetarian: true, avoid: 'sesame' })
  assert.deepEqual((await view(b)).weeks[0].kits, [kits.Black])
  await send(b, { action: 'choose', week: '2027-03-08', kits: [kits.Black, kits.Gochujang] }, 409)
  await send(a, { action: 'choose', week: '2027-03-08', kits: [kits.Black] }, 400)
  await send(a, { action: 'choose', week: '2027-03-08', kits: [kits.Black, kits.Lemon] })
})
await test('locking freezes boxes and adds up the shopping', async () => {
  await refused(409, '/api/lock', 'POST', { week: '2027-03-08' })
  time = new Date('2027-03-04T10:00:00')
  await send(a, { action: 'choose', week: '2027-03-08', skip: true }, 409)
  const r = await ok('/api/lock', 'POST', { week: '2027-03-08' })
  assert.deepEqual([r.made, r.short], [2, ['bo']])
  const k = await kitchen()
  assert.equal(k.shopping.find((s) => s.item === 'black beans').qty, 480)
  assert.equal(k.shopping.find((s) => s.item === 'lemon').qty, 1)
  assert.equal(k.boxes.find((x) => x.name === 'ann').total, 4 * 850)
  const box = k.boxes[0]
  await refused(409, '/api/boxes/' + box.sub, 'POST', { week: '2027-03-08', step: 'sent' })
  await ok('/api/boxes/' + box.sub, 'POST', { week: '2027-03-08', step: 'packed' })
  assert.ok((await view(a)).past[0].kits[0].ingredients.join().includes('black beans'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('shopping_list', { week: '2027-03-08' })).content[0].text.includes('example.test')) })
await h.screens([['Kits and people', 'Subscribers'], ['Settings', 'Webhooks'], ['Week', 'On the menu']], { publicPages: ['/?menu', '/?me=' + a] })
await h.done()
