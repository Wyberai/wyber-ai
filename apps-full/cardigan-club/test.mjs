import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let P, Y, token, ktoken
const book = () => ok('/api/public/book', 'GET', null, out)
const order = (extra, status) => { const body = { pattern: P['Cable'], yarn: Y.Oatmeal, name: 'N', email: 'n@example.test', chest: 100, length: 60, sleeve: 55, ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const studio = () => ok('/api/studio')
const byRef = async (ref) => (await studio()).orders.find((o) => o.ref === ref)
const gram = async (c) => (await studio()).yarns.find((y) => y.colour === c).grams
const view = (t) => ok('/api/public/order/' + t, 'GET', null, out)

await test('yarn reserved; measurements checked', async () => {
  const d = await book()
  P = Object.fromEntries(d.patterns.map((p) => [p.name.split(' ')[0], p.id])); Y = Object.fromEntries(d.yarns.map((y) => [y.colour, y.id]))
  await order({ chest: 5 }, 400)
  await order({ yarn: Y.Navy }, 409)
  const r = await order({})
  token = r.token
  assert.deepEqual([r.state, r.due], ['waiting for deposit', '2027-03-22'])
  assert.equal(await gram('Oatmeal'), 3200)
})
await test('the book fills: list, then closed', async () => {
  await ok('/api/settings', 'PATCH', { weeksOpen: '5' })
  assert.equal((await order({})).state, 'waiting for deposit')
  const l = await order({})
  assert.equal(l.state, 'waitlist')
  await ok('/api/settings', 'PATCH', { weeksOpen: '3' })
  await order({}, 409)
  await ok('/api/settings', 'PATCH', { weeksOpen: '5' })
  const c = await byRef('CC102')
  await ok(`/api/orders/${c.id}/cancel`, 'POST', {})
  assert.equal((await view(l.token)).state, 'waiting for deposit')
})
await test('deposit, knit, balance, post', async () => {
  const s = await studio()
  const o = await byRef('CC101'), k = s.knitters.find((x) => x.name === 'Brenda')
  ktoken = k.token
  await refused(409, `/api/orders/${o.id}/assign`, 'POST', { knitter: k.id })
  await ok(`/api/orders/${o.id}/pay`, 'POST', { amount: o.deposit })
  await ok(`/api/orders/${o.id}/assign`, 'POST', { knitter: k.id })
  await refused(409, `/api/public/order/${token}/cancel`, 'POST', {}, out)
  await ok('/api/public/knitter/' + ktoken, 'POST', { order: o.id, progress: 60 }, out)
  await refused(400, '/api/public/knitter/' + ktoken, 'POST', { order: o.id, progress: 40 }, out)
  await ok('/api/public/knitter/' + ktoken, 'POST', { order: o.id, progress: 100 }, out)
  await refused(409, `/api/orders/${o.id}/post`, 'POST', { tracking: 'T' })
  await ok(`/api/orders/${o.id}/pay`, 'POST', { amount: o.price - o.deposit })
  await ok(`/api/orders/${o.id}/post`, 'POST', { tracking: 'T' })
  assert.equal((await view(token)).state, 'posted')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('order_book', {})).content[0].text.includes('Cable')) })
await h.screens([['Yarn and knitters', 'Patterns'], ['Settings', 'Webhooks'], ['Order book', 'CC101']], { publicPages: ['/?book', '/?order=' + token, '/?knitter=' + ktoken] })
await h.done()
