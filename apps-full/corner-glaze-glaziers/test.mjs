import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, quote } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, J
const out = { cookie: '' }
const body = (name, extra) => ({ name, address: name + ' Road', service: 'Misted unit swap', broken: 'b', phone: '1', email: 'c@example.test', ...extra })
const act = (b) => ok(`/api/jobs/${J}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/jobs/${J}`, 'POST', b)
const see = () => ok('/api/public/job/' + token, 'GET', null, out)
const pane = { what: 'measure', width: 1000, height: 1200, glass: 'Double glazed unit', place: 'Window above waist height' }
const find = async (name) => (await ok('/api/van')).jobs.find((j) => j.name === name).id

await test('price from the size with a smallest pane', async () => {
  assert.equal(quote(1000, 1200, 'Double glazed unit', false), 24300)
  assert.equal(quote(100, 100, 'Single float', true), 16100)
})
await test('open ones go to the top and are made safe first', async () => {
  await ok('/api/public/calls', 'POST', body('Ann'), out)
  token = (await ok('/api/public/calls', 'POST', body('Bea', { open: true }), out)).token
  sam = await h.staff()
  time = new Date('2027-03-10T09:40:00')
  const jobs = (await ok('/api/van')).jobs
  assert.deepEqual([jobs[0].name, jobs[0].waiting], ['Bea', 40])
  J = jobs[0].id
  await no(409, pane)
  await act({ what: 'eta', eta: 'by 11' })
  assert.equal((await see()).eta, 'by 11')
  await act({ what: 'board' })
})
await test('safety glass where people can fall into it', async () => {
  await no(409, { ...pane, place: 'In or beside a door' })
  await act({ ...pane, place: 'In or beside a door', glass: 'Toughened' })
  assert.equal((await see()).price, 33200)
})
await test('ordered glass cannot be cancelled', async () => {
  await no(409, { what: 'arrived' })
  await ok(`/api/public/job/${token}/accept`, 'POST', {}, out)
  await refused(409, `/api/public/job/${token}/accept`, 'POST', {}, out)
  await no(409, { what: 'cancel' })
  await no(409, pane)
  await act({ what: 'arrived' })
  await no(409, { what: 'fitted' })
  await act({ what: 'fit', date: '2027-03-15' })
  await no(409, { what: 'fitted' })
  time = new Date('2027-03-15T10:00:00')
  await refused(409, `/api/jobs/${J}/paid`, 'POST', {})
  await act({ what: 'fitted' })
  await ok(`/api/jobs/${J}/paid`, 'POST', {}, { cookie: sam })
  assert.equal((await see()).paid, true)
})
await test('a second job on order', async () => {
  token = (await ok('/api/public/calls', 'POST', body('Zed'), out)).token
  J = await find('Zed')
  await act(pane)
  await ok(`/api/public/job/${token}/accept`, 'POST', {}, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('glass_price', { width: 500, height: 500, glass: 'Mirror' })).content[0].text; assert.ok(t.includes('10200')) })
await h.screens([['Glass order', '1000 × 1200'], ['Admin', 'API keys'], ['Call outs', 'Zed Road']], { start: '/?admin', publicPages: ['/?job=' + token] })
await h.done()
