import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
const req = (start, end, o = {}) => ({ roomId: 'hall', title: 'Party', date: '2027-03-06', start, end, contact: 'Secret Name', email: 's@example.test', ...o })
let a, b, token
const hire = async (i) => (await ok('/api/hires')).find((x) => x.id === i)
const act = (i, action, extra) => ok('/api/hires/' + i, 'POST', { action, ...extra })

await test('services repeat and refuse clashes', async () => {
  await ok('/api/services', 'POST', { roomId: 'hall', title: 'Lunch', date: '2027-03-13', start: '12:00', end: '14:00', weeks: 2 })
  await refused(409, '/api/services', 'POST', { roomId: 'hall', title: 'x', date: '2027-03-20', start: '14:15', end: '15:00' })
})
await test('two requests may wait; only one is approved', async () => {
  a = (await ok('/api/hires', 'POST', req('10:00', '12:00'))).id
  b = (await ok('/api/hires', 'POST', req('11:00', '13:00'))).id
  assert.equal((await hire(a)).fee, 5000)
  await act(a, 'approve')
  await refused(409, '/api/hires/' + b, 'POST', { action: 'approve' })
  await refused(409, '/api/public/request', 'POST', req('12:15', '13:00'), out)
  await refused(400, '/api/hires/' + b, 'POST', { action: 'decline' })
  await act(b, 'decline', { reason: 'Taken' })
})
await test('deposit and fee confirm it; deposit returns after', async () => {
  await refused(403, `/api/hires/${a}/pay`, 'POST', { amount: 1 }, as)
  await ok(`/api/hires/${a}/pay`, 'POST', { amount: 5000 })
  assert.equal((await hire(a)).stage, 'approved')
  await refused(409, `/api/hires/${a}/pay`, 'POST', { amount: 99999 })
  await ok(`/api/hires/${a}/pay`, 'POST', { amount: 7500 })
  assert.equal((await hire(a)).stage, 'confirmed')
  await refused(409, `/api/hires/${a}/refund`, 'POST', {})
  await act(a, 'cancel')
  await ok(`/api/hires/${a}/refund`, 'POST', {})
})
await test('the public page hides who hired', async () => {
  const c = (await ok('/api/hires', 'POST', req('15:00', '16:00'))).id
  await act(c, 'approve', { fee: 0 })
  const w = await ok('/api/public/whats-on', 'GET', null, out)
  assert.ok(w.days.some((d) => d.title === 'Private booking'))
  assert.ok(!JSON.stringify(w).includes('Party') && !JSON.stringify(w).includes('Secret'))
  token = (await hire(c)).token
  assert.equal((await ok('/api/public/booking/' + token, 'GET', null, out)).title, 'Party')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('calendar', { from: '2027-03-01', to: '2027-03-31' })).content[0].text.includes(token)) })
await h.screens([['Hires', 'Enter request'], ['Settings', 'Webhooks'], ['Week', 'Party']], { publicPages: ['/?whatson', '/?booking=' + token] })
await h.done()
