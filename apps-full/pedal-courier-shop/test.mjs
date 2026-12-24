import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let road, cargo, token, rt
const body = (extra) => ({ from_zone: 'Centre', from_addr: 'a', to_zone: 'University', to_addr: 'b', to_name: 'Sam', kg: 2, speed: 'standard', name: 'N', email: 'n@example.test', ...extra })
const send = (extra, status) => (status ? refused(status, '/api/public/send', 'POST', body(extra), out) : ok('/api/public/send', 'POST', body(extra), out))
const desk = () => ok('/api/dispatch')
const byRef = async (ref) => (await desk()).runs.find((r) => r.ref === ref)
const assign = async (ref, rider, status) => { const r = await byRef(ref); return status ? refused(status, `/api/runs/${r.id}/assign`, 'POST', { rider }) : ok(`/api/runs/${r.id}/assign`, 'POST', { rider }) }
const step = (b, status) => (status ? refused(status, '/api/public/rider/' + rt, 'POST', b, out) : ok('/api/public/rider/' + rt, 'POST', b, out))

await test('no riders means paused', async () => {
  await send({}, 409)
  await ok('/api/riders', 'POST', { name: 'Iris' })
  await ok('/api/riders', 'POST', { name: 'Tomo', cargo: true })
  const d = await desk()
  road = d.riders.find((r) => r.name === 'Iris').id; cargo = d.riders.find((r) => r.name === 'Tomo').id
  rt = d.riders.find((r) => r.name === 'Tomo').token
})
await test('price by rings, weight and speed', async () => {
  assert.equal((await ok('/api/public/quote', 'POST', body(), out)).price, 1500)
  assert.equal((await ok('/api/public/quote', 'POST', body({ kg: 12, speed: 'express' }), out)).price, 3040)
  await refused(400, '/api/public/quote', 'POST', body({ to_zone: 'Mars' }), out)
  token = (await send({ kg: 12 })).token
})
await test('surge when stretched; a stale quote is refused', async () => {
  await ok('/api/settings', 'PATCH', { surgeAt: '1' })
  await send({})
  assert.equal((await ok('/api/public/quote', 'POST', body(), out)).price, 1950)
  await send({ price: 1500 }, 409)
})
await test('cargo bike, pick up, sign, late', async () => {
  await assign('PC1001', road, 409)
  await assign('PC1001', cargo)
  const id_ = (await byRef('PC1001')).id
  await step({ action: 'deliver', run: id_, signed: 'x' }, 409)
  await step({ action: 'pick', run: id_ })
  await refused(409, `/api/public/track/${token}/cancel`, 'POST', {}, out)
  await step({ action: 'deliver', run: id_, signed: '' }, 400)
  await step({ action: 'deliver', run: id_, signed: 'Sam' })
  const v = await ok('/api/public/track/' + token, 'GET', null, out)
  assert.deepEqual([v.state, v.signed], ['delivered', 'Sam'])
  await ok(`/api/runs/${id_}/billed`, 'POST', {})
  time = new Date('2027-03-01T14:00:00')
  assert.equal((await byRef('PC1002')).late, true)
})
await test('clocking off returns unpicked runs', async () => {
  await assign('PC1002', road)
  await ok(`/api/riders/${road}/shift`, 'POST', { on: false })
  assert.equal((await byRef('PC1002')).state, 'waiting')
  await assign('PC1002', road, 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('late_runs', {})).content[0].text.includes('PC1002')) })
await h.screens([['Riders', 'Zones'], ['Settings', 'Webhooks'], ['Dispatch', 'PC1001']], { publicPages: ['/?send', '/?track=' + token, '/?rider=' + rt] })
await h.done()
