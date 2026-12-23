import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let ids, token
const shop = () => ok('/api/public/shop', 'GET', null, out)
const bench = () => ok('/api/bench')
const order = (extra, status) => { const body = { ...ids, name: 'N', email: 'n@example.test', to_name: 'T', to_address: 'a', arrive: '2027-03-20', ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }
const step = async (ref, name, body = {}, status) => { const j = (await bench()).jobs.find((x) => x.ref === ref); return status ? refused(status, `/api/jobs/${j.id}/${name}`, 'POST', body) : ok(`/api/jobs/${j.id}/${name}`, 'POST', body) }

await test('paper stock and posting dates', async () => {
  await ok('/api/papers', 'POST', { name: 'Kraft', kind: 'paper', colour: '#aa8855', stock: 5 })
  await ok('/api/papers', 'POST', { name: 'Red', kind: 'ribbon', colour: '#aa0000', stock: 9 })
  await ok('/api/services', 'POST', { size: 'Medium', about: 'a', price: 900, postage: 700, units: 2 })
  const d = await shop()
  ids = { service: d.services[0].id, paper: d.papers.find((p) => p.kind === 'paper').id, ribbon: d.papers.find((p) => p.kind === 'ribbon').id }
  await order({ arrive: '2027-03-03' }, 409)
  const r = await order({})
  token = r.token
  assert.deepEqual([r.total, r.send_by], [1600, '2027-03-17'])
})
await test('a full day moves the wrap earlier', async () => {
  await ok('/api/settings', 'PATCH', { perDay: '2' })
  assert.equal((await order({})).send_by, '2027-03-16')
  await order({}, 409)
  await step('WW102', 'cancel')
  assert.equal((await bench()).papers.find((p) => p.name === 'Kraft').stock, 3)
})
await test('steps run in order and pay before post', async () => {
  await step('WW101', 'wrapped', {}, 409)
  await step('WW101', 'received')
  await refused(409, `/api/public/job/${token}/cancel`, 'POST', {}, out)
  await step('WW101', 'wrapped')
  await step('WW101', 'posted', { tracking: 'T1' }, 409)
  await step('WW101', 'paid')
  await step('WW101', 'posted', { tracking: 'T1' })
  assert.equal((await ok('/api/public/job/' + token, 'GET', null, out)).tracking, 'T1')
})
await test('closing the book', async () => {
  await ok('/api/settings', 'PATCH', { open: '0' })
  assert.equal((await shop()).stage, 'ended')
  await order({}, 409)
  await ok('/api/settings', 'PATCH', { open: '1' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('wrapping_options', {})).content[0].text.includes('Kraft')) })
await h.screens([['Paper and sizes', 'Paper used'], ['Settings', 'Webhooks'], ['Bench', 'WW101']], { publicPages: ['/?order', '/?job=' + token] })
await h.done()
