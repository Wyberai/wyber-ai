import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let S, token
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const book = (extra, status) => post('/api/public/book', { name: 'N', email: 'n@example.test', racquet: 'Blade', string: S, mains: 52, drop_date: '2027-03-01', ...extra }, status)
const bench = () => ok('/api/bench')
const mine = () => ok('/api/public/mine/' + token, 'GET', null, out)
const step = async (ref, name, status) => { const j = (await bench()).jobs.find((x) => x.ref === ref); return status ? refused(status, `/api/jobs/${j.id}/${name}`, 'POST', {}) : ok(`/api/jobs/${j.id}/${name}`, 'POST', {}) }

await test('stock, tension limits and a full bench', async () => {
  await ok('/api/settings', 'PATCH', { perNight: '2' })
  await ok('/api/strings_', 'POST', { name: 'Poly', type: 'Polyester', price: 1200, sets: 3 })
  S = (await ok('/api/public/shop', 'GET', null, out)).strings[0].id
  await book({ mains: 90 }, 400)
  const r = await book({})
  token = r.token
  assert.equal(r.price, 3000)
  assert.equal((await book({ email: 'b@example.test' })).ref, 'ST102')
  await book({ email: 'c@example.test' }, 409)
})
await test('same again uses the remembered tension', async () => {
  const j = (await mine()).jobs[0]
  await post('/api/public/mine/' + token, { action: 'again', job: j.id, drop_date: '2027-03-02' })
  const d = await mine()
  assert.deepEqual([d.jobs.length, d.jobs[0].mains, d.jobs[0].crosses], [2, 52, 52])
  await book({ drop_date: '2027-03-03' }, 409)
})
await test('cancelling returns the set', async () => {
  await post('/api/public/mine/' + token, { action: 'cancel', job: (await mine()).jobs[0].id })
  assert.equal((await bench()).strings[0].sets, 1)
})
await test('in, strung, paid, collected', async () => {
  await step('ST101', 'strung', 409)
  await step('ST101', 'received')
  await step('ST101', 'strung')
  await step('ST101', 'collected', 409)
  await step('ST101', 'paid')
  await step('ST101', 'collected')
})
await test('one reminder after a while', async () => {
  const sent = async () => (await ok('/api/outbox')).filter((m) => m.subject.startsWith('Time to restring')).length
  time = new Date('2027-06-15T09:00:00')
  await bench(); await bench()
  assert.equal(await sent(), 1)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('strings_and_nights', {})).content[0].text.includes('Poly')) })
await h.screens([['Strings', 'Sets left'], ['Settings', 'Webhooks'], ['Bench', 'ST101']], { publicPages: ['/?shop', '/?mine=' + token] })
await h.done()
