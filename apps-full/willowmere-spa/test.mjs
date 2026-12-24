import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday. The dates below are Fridays, when all three therapists work.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, sam, token, voucher
const out = { cookie: '' }
const R = (name) => S.rituals.find((r) => r.name === name).id
const body = (ritual, start, extra) => ({ ritual: R(ritual), date: '2027-03-19', start, name: 'N', email: 'n@example.test', ...extra })
const book = async (ritual, start, extra) => (await ok('/api/public/visits', 'POST', body(ritual, start, extra), out)).token
const full = (ritual, start, extra) => refused(409, '/api/public/visits', 'POST', body(ritual, start, extra), out)
const mine = (t) => ok('/api/public/visit/' + t, 'GET', null, out)

await test('therapists and rooms both limit', async () => {
  S = await ok('/api/public/spa', 'GET', null, out)
  await book('Couples room', 600)
  await book('Full body', 600)
  await full('Back and neck', 600)
  await full('Back and neck', 660)
  await book('Back and neck', 690)
  await refused(400, '/api/public/visits', 'POST', body('Full day', 300), out)
  await full('Full day', 780)
})
await test('pregnancy limits the choice', async () => {
  await full('Hot stone', 900, { pregnant: true })
  await book('Pregnancy massage', 900, { pregnant: true })
})
await test('voucher pays, and comes back on cancel', async () => {
  sam = await h.staff()
  voucher = (await ok('/api/vouchers', 'POST', { for: 'A', amount: 5000 }, { cookie: sam })).code
  token = await book('Facial', 1020, { voucher: voucher.toLowerCase() })
  assert.equal((await mine(token)).due, 2200)
  await refused(404, '/api/public/visits', 'POST', body('Back and neck', 1080, { voucher }), out)
  await ok('/api/public/visit/' + token, 'POST', {}, out)
  assert.equal((await ok('/api/vouchers')).vouchers[0].balance, 5000)
  token = await book('Facial', 1020, { voucher })
})
await test('48 hours to cancel', async () => {
  time = new Date('2027-03-18T09:00:00')
  await refused(409, '/api/public/visit/' + token, 'POST', {}, out)
  assert.equal((await mine(token)).late, true)
  const d = await ok('/api/day/2027-03-19', 'GET', null, { cookie: sam })
  await refused(409, `/api/visits/${d.visits[0].id}`, 'POST', { what: 'done' })
  time = new Date('2027-03-19T20:00:00')
  await ok(`/api/visits/${d.visits[0].id}`, 'POST', { what: 'done' }, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_times', { ritual: 'facial', date: '2027-03-26' })).content[0].text; assert.ok(t.includes('10:00') && !t.includes('@')) })
await h.screens([['Vouchers', 'Make voucher'], ['Admin', 'Who works when'], ['Diary', 'Diary']], { start: '/?admin', publicPages: ['/?visit=' + token] })
await h.done()
