import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, working } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, O
const out = { cookie: '' }
const body = (name, slot = '09:00') => ({ name, slot, date: '2027-03-12', wants: 'bay', address: name + ' Row', phone: '1', email: 't@example.test' })
const slots = (d = '2027-03-12') => ok('/api/public/slots?date=' + d, 'GET', null, out)
const act = (b) => ok(`/api/orders/${O}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/orders/${O}`, 'POST', b)
const see = () => ok('/api/public/job/' + token, 'GET', null, out)

await test('drops rounded to the pattern repeat', async () => {
  const w = working({ style: 'Pencil pleat', width: 240, drop_: 210, fabric_width: 137, repeat_: 64, per_metre: 2000 })
  assert.deepEqual([w.widths, w.cut, w.metres, w.total], [4, 256, 10.3, 10.3 * 2900 + 4 * 6500])
  assert.equal(working({ style: 'Track fitting', width: 100, drop_: 100 }).total, 4000)
})
await test('one measure per time, no Sundays', async () => {
  token = (await ok('/api/public/measures', 'POST', body('Ann'), out)).token
  await refused(409, '/api/public/measures', 'POST', body('Bea'), out)
  assert.ok(!(await slots()).includes('09:00'))
  assert.equal((await slots('2027-03-14')).length, 0)
})
await test('quote needs windows; accept then half deposit', async () => {
  sam = await h.staff()
  O = (await ok('/api/workroom')).orders[0].id
  await no(409, { what: 'quote' })
  await no(400, { what: 'window', room: 'x', style: 'Roman blind', width: 5, drop: 100 })
  await act({ what: 'window', room: 'Kitchen', style: 'Roman blind', width: 100, drop: 120, per_metre: 2000 })
  assert.equal((await see()).windows.length, 0)
  await act({ what: 'quote' })
  const q = (await see()).quote
  assert.equal(q, 1.5 * 2900 + 7500)
  await no(409, { what: 'payment', amount: q })
  await ok(`/api/public/job/${token}/accept`, 'POST', {}, out)
  await no(400, { what: 'payment', amount: 100 })
  await act({ what: 'payment', amount: Math.ceil(q / 2) })
  await no(409, { what: 'window', room: 'y', style: 'Roman blind', width: 100, drop: 100 })
})
await test('made, fitted only when paid', async () => {
  await no(409, { what: 'fit', date: '2027-03-30' })
  await act({ what: 'advance' }); await act({ what: 'advance' })
  await act({ what: 'fit', date: '2027-03-30' })
  await no(409, { what: 'fitted' })
  time = new Date('2027-03-30T10:00:00')
  await no(409, { what: 'fitted' })
  const v = await see()
  await act({ what: 'payment', amount: v.quote - v.paid })
  await act({ what: 'fitted' })
  assert.equal((await see()).state, 'fitted')
})
await test('closing a job frees its time', async () => {
  await ok('/api/public/measures', 'POST', { ...body('Cy'), date: '2027-04-02' }, out)
  O = (await ok('/api/workroom')).orders.find((o) => o.name === 'Cy').id
  await act({ what: 'drop' })
  token = (await ok('/api/public/measures', 'POST', { ...body('Zed'), date: '2027-04-02' }, out)).token
  O = (await ok('/api/workroom')).orders.find((o) => o.name === 'Zed').id
  await act({ what: 'window', room: 'Snug', style: 'Wave heading', width: 180, drop: 200, per_metre: 3000 })
  await act({ what: 'quote' }); await ok(`/api/public/job/${token}/accept`, 'POST', {}, out)
  await act({ what: 'payment', amount: (await see()).quote })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('fabric_working', { style: 'Pencil pleat', width: 240, drop: 210 })).content[0].text; assert.ok(t.includes('"widths"')) })
await h.screens([['Cutting list', 'Snug'], ['Admin', 'API keys'], ['Jobs', 'Zed']], { start: '/?admin', publicPages: ['/?job=' + token] })
await h.done()
