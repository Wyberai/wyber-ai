import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, O
const out = { cookie: '' }
const shop = () => ok('/api/public/shop', 'GET', null, out)
const body = async (name, extra) => { const s = (await shop()).slots[0]; return { name, garment: 'Shirt', occasion: 'o', date: s.date, time: s.time, phone: '1', email: `${name}@example.test`, ...extra } }
const act = (b) => ok(`/api/orders/${O}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/orders/${O}`, 'POST', b)
const mine = () => ok('/api/public/order/' + token, 'GET', null, out)
const next = (note) => act({ what: 'next', note })

await test('each fitting slot once', async () => {
  const first = await body('ana', { wanted: '2027-03-25' })
  token = (await ok('/api/public/orders', 'POST', first, out)).token
  await refused(409, '/api/public/orders', 'POST', { ...first, email: 'x@example.test' }, out)
})
await test('measured, quoted, half paid before cutting', async () => {
  sam = await h.staff()
  O = (await ok('/api/bench')).orders[0].id
  await no({ what: 'next' })
  await refused(400, `/api/orders/${O}`, 'POST', { what: 'measure', measures: { chest: 100 } })
  await act({ what: 'measure', measures: { chest: 100, waist: 84, neck: 39, sleeve: 63 } })
  await no({ what: 'next' })
  await act({ what: 'quote', cloth: 'Poplin', price: 14000 })
  await act({ what: 'payment', amount: 6000 })
  await no({ what: 'next' })
  await act({ what: 'payment', amount: 1000 })
  await next()
  await no({ what: 'quote', cloth: 'x', price: 1 })
})
await test('the basted fitting cannot be skipped', async () => {
  await next()
  assert.equal((await mine()).canBook, true)
  const s = (await mine()).slots[0]
  await ok('/api/public/order/' + token, 'POST', { what: 'book', date: s.date, time: s.time }, out)
  await refused(400, `/api/orders/${O}`, 'POST', { what: 'next' })
  await next('Take in the sides')
  await next()
  await no({ what: 'next' })
  await refused(400, `/api/orders/${O}`, 'POST', { what: 'payment', amount: 99999 })
  await act({ what: 'payment', amount: 7000 })
  await next()
  await no({ what: 'next' })
  const v = await mine()
  assert.deepEqual([v.stage, v.history.length, v.measures], ['collected', 6, undefined])
  token = (await ok('/api/public/orders', 'POST', await body('zed'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('fitting_diary', {})).content[0].text; assert.ok(t.includes('Shirt') && !t.includes('@')) })
await h.screens([['Diary', 'zed'], ['Admin', 'API keys'], ['Orders', 'zed']], { start: '/?admin', publicPages: ['/?order=' + token] })
await h.done()
