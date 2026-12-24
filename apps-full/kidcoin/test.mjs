import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let K, token, G
const kid = async () => (await ok('/api/family')).kids[0]
const child = (what, body, status) => (status ? refused(status, `/api/public/kid/${token}/${what}`, 'POST', body, { cookie: '' }) : ok(`/api/public/kid/${token}/${what}`, 'POST', body, { cookie: '' }))

await test('weekly money lands on time, once', async () => {
  await ok('/api/kids', 'POST', { name: 'Maya', weekly: 500 })
  assert.equal((await kid()).spare, 0)
  time = new Date('2027-03-25T09:00:00')
  const k = await kid()
  assert.deepEqual([k.spare, k.next, (await kid()).spare], [1000, '2027-03-31', 1000])
  K = k.id; token = k.token
})
await test('saving toward a goal', async () => {
  await child('goal', { name: 'Kite', price: 800 })
  G = (await kid()).goals[0].id
  await child('save', { goal: G, amount: 900 }, 400)
  await child('save', { goal: G, amount: 600 })
  assert.deepEqual([(await kid()).spare, (await kid()).goals[0].stage], [400, 'saving'])
  await child('save', { goal: G, amount: -100 })
  await refused(409, `/api/goals/${G}/bought`, 'POST', {})
  await child('save', { goal: G, amount: 300 })
  await ok(`/api/goals/${G}/bought`, 'POST', {})
  assert.equal((await kid()).goals[0].stage, 'earned')
})
await test('jobs pay only when a grown-up agrees', async () => {
  await ok(`/api/kids/${K}/jobs`, 'POST', { name: 'Dishes', pays: 100 })
  const j = (await kid()).jobs[0].id
  await refused(409, `/api/jobs/${j}/approve`, 'POST', {})
  await child('job', { job: j })
  assert.equal((await kid()).spare, 200)
  await ok(`/api/jobs/${j}/approve`, 'POST', {})
  assert.equal((await kid()).spare, 300)
  await refused(409, `/api/kids/${K}/money`, 'POST', { what: 'sweets', amount: -301 })
  await refused(404, '/api/public/kid/nope', 'GET', null, { cookie: '' })
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_job', { child: 'maya', name: 'Rake', pays: 150 }); assert.ok((await mcp('pocket_money', {})).content[0].text.includes('Maya')) })
await h.screens([['Me⚙', 'home screen'], ['Family', 'Kite']], { publicPages: ['/?kid=' + token] })
await h.done()
