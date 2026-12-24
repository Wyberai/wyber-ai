import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = (name, extra) => ({ name, kind: 'Guest book', cover: 'Cloth', copies: 1, pages: 40, detail: 'd', lettering: 'Ana & Lu', email: 'a@example.test', ...extra })
const act = (b) => ok(`/api/projects/${P}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/projects/${P}`, 'POST', b)
const see = () => ok('/api/public/project/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/project/' + token, 'POST', b, out)

await test('quoted with a sample and a likely date', async () => {
  await refused(400, '/api/public/projects', 'POST', body('x', { needed: '2027-01-01' }), out)
  token = (await ok('/api/public/projects', 'POST', body('Ana', { needed: '2027-03-12' }), out)).token
  sam = await h.staff()
  P = (await ok('/api/bench')).projects[0].id
  await refused(400, `/api/projects/${P}`, 'POST', { what: 'quote', price: 8000, hours: 12, sample: '' })
  await no({ what: 'payment', amount: 100 })
  await act({ what: 'quote', price: 8000, hours: 12, sample: 'Blue linen' })
  assert.equal((await see()).about, '2027-03-12')
})
await test('lettering confirmed before approval', async () => {
  await refused(400, '/api/public/project/' + token, 'POST', { what: 'approve', lettering: 'Ana & Lou' }, out)
  await say({ what: 'approve', lettering: 'Ana & Lou', proofed: true })
  assert.equal((await see()).lettering, 'Ana & Lou')
  await no({ what: 'quote', price: 9000, hours: 2, sample: 's' })
  await no({ what: 'decline', why: 'w' })
})
await test('half before the bench, all before it leaves', async () => {
  await no({ what: 'received' })
  await act({ what: 'payment', amount: 4000 })
  time = new Date('2027-03-12T09:00:00')
  await act({ what: 'received' })
  const p = (await ok('/api/bench')).projects[0]
  assert.deepEqual([p.ready, p.late], ['2027-03-16', true])
  await act({ what: 'finished' })
  await no({ what: 'out' })
  await act({ what: 'payment', amount: 4000 })
  await act({ what: 'out' })
})
await test('messages both ways', async () => {
  token = (await ok('/api/public/projects', 'POST', body('Zed'), out)).token
  P = (await ok('/api/bench')).projects[0].id
  await act({ what: 'say', body: 'Portrait or landscape?' })
  await say({ what: 'say', body: 'Landscape' })
  assert.deepEqual((await see()).talk.map((m) => m.who), ['bindery', 'you'])
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('bench_queue', {})).content[0].text; assert.ok(t.includes('ready_about') && !t.includes('Zed')) })
await h.screens([['Admin', 'API keys'], ['Projects', 'Zed']], { start: '/?admin', publicPages: ['/?project=' + token] })
await h.done()
