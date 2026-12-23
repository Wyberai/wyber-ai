import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, imageSize, dpiFor, parseBreaks } from './app.mjs'

let time = new Date('2027-03-05T10:00:00') // a Friday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let cards, token, jid
// A PNG header is all the server reads.
const png = (w, h_) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h_, 20); return 'data:image/png;base64,' + b.toString('base64') }
const place = (extra, status) => { const body = { product: cards, qty: 100, name: 'N', email: 'n@example.test', file: png(1063, 650), ...extra }; return status ? refused(status, '/api/public/job', 'POST', body, out) : ok('/api/public/job', 'POST', body, out) }
const view = () => ok('/api/public/job/' + token, 'GET', null, out)
const answer = (body, status) => (status ? refused(status, '/api/public/job/' + token, 'POST', body, out) : ok('/api/public/job/' + token, 'POST', body, out))
const next = (status) => (status ? refused(status, `/api/jobs/${jid}/next`, 'POST', {}) : ok(`/api/jobs/${jid}/next`, 'POST', {}))

await test('size is read from the file and dpi worked out', async () => {
  assert.deepEqual(imageSize(Buffer.from(png(40, 30).split(',')[1], 'base64')), { type: 'image/png', w: 40, h: 30 })
  assert.equal(imageSize(Buffer.from('not an image at all, honestly, no')), null)
  assert.ok(dpiFor(650, 1063, 90, 55) >= 299)
  assert.deepEqual(parseBreaks('200:5, x, 100:3'), [[100, 3], [200, 5]])
  cards = (await ok('/api/public/products', 'GET', null, out)).products.find((p) => p.name === 'Business cards').id
  await place({ file: png(300, 200) }, 400)
  await place({ file: 'data:image/png;base64,aGVsbG8=' }, 400)
  await place({ qty: 7 }, 400)
})
await test('nothing prints before the customer approves', async () => {
  const r = await place({})
  token = r.token
  assert.equal((await view()).total, 2400)
  jid = (await ok('/api/shop')).jobs[0].id
  await next(409)
  await answer({ answer: 'approve' }, 409)
  await ok(`/api/jobs/${jid}/proof`, 'POST', { message: 'check' })
  await answer({ answer: 'change', message: 'bigger name' })
  await ok(`/api/jobs/${jid}/proof`, 'POST', {})
})
await test('a new file voids the proof; due date skips the weekend', async () => {
  await answer({ action: 'file', file: png(2126, 1300) })
  assert.equal((await view()).state, 'checking')
  await ok(`/api/jobs/${jid}/proof`, 'POST', {})
  await answer({ answer: 'approve' })
  assert.equal((await view()).due, '2027-03-10')
  await answer({ action: 'file', file: png(2126, 1300) }, 409)
  await answer({ action: 'cancel' }, 409)
})
await test('paid before collection', async () => {
  await next(); await next()
  await next(409)
  await ok(`/api/jobs/${jid}/paid`, 'POST', {})
  await next()
  assert.equal((await view()).state, 'collected')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('press_queue', {})).content[0].text.includes('example.test')) })
await h.screens([['Products', 'Prices'], ['Settings', 'Webhooks'], ['Press', 'PM2001']], { publicPages: ['/?order', '/?job=' + token] })
await h.done()
