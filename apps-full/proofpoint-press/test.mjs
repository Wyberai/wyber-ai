import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const data = 'data:image/png;base64,iVBORw0KGgo='
let p, token
const get = () => ok('/api/proofs/' + p)
const up = (status) => (status ? refused(status, `/api/proofs/${p}/versions`, 'POST', { data }) : ok(`/api/proofs/${p}/versions`, 'POST', { data }))
const client = (body, status) => (status ? refused(status, '/api/public/proof/' + token, 'POST', body, out) : ok('/api/public/proof/' + token, 'POST', body, out))
const approve = (version, o = {}) => ({ action: 'approve', version, checked: true, name: 'Cam Lee', ...o })

await test('nothing to approve before an upload', async () => {
  p = (await ok('/api/proofs', 'POST', { job: 'J', client: 'C', email: 'c@example.test', due: '2027-03-09' })).id
  token = (await get()).token
  await client(approve(0), 409)
  await up()
})
await test('open comments block approval', async () => {
  await client({ version: 1, x: 100, y: 100, body: 'Typo' })
  await client(approve(1), 409)
  await client({ version: 1, x: 2000, y: 1, body: 'x' }, 400)
})
await test('approval is of the exact latest version', async () => {
  await up()
  await client(approve(1), 409)
  await client(approve(2, { checked: false }), 400)
  await client(approve(2))
  assert.equal((await get()).approved, 2)
})
await test('an approved proof is locked', async () => {
  await up(409)
  await client({ version: 2, x: 1, y: 1, body: 'late' }, 409)
  await client(approve(2), 409)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('proofs', {})).content[0].text.includes(token)) })
await h.screens([['Settings', 'Webhooks'], ['Jobs', 'approved']], { publicPages: ['/?proof=' + token] })
await h.done()
