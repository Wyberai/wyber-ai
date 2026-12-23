import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, plan } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let n
const post = (what, body) => ok(`/api/batches/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/batches/${n}/${what}`, 'POST', body ?? {})
const house = () => ok('/api/glasshouse')

await test('works back from the ready date', async () => {
  const p = plan({ germ: 8, pot: 21, ready: 56, rate: 90, cells: 72 }, '2027-05-01', 180)
  assert.deepEqual([p.sow, p.seeds, p.trays], ['2027-03-06', 200, 3])
  assert.equal((await ok('/api/plan?crop=tomato&wanted=10&ready=2027-03-10')).tooLate, true)
})
await test('benches fill up', async () => {
  n = (await ok('/api/batches', 'POST', { crop: 'tomato', seeds: 720, bench: 'Heated bench' })).number
  await refused(409, '/api/batches', 'POST', { crop: 'tomato', seeds: 800, bench: 'Heated bench' })
  assert.equal((await house()).benches.find((b) => b.id === 'Heated bench').used, 10)
})
await test('count, pot on, ready, sell, in that order', async () => {
  await no(409, 'pot', { plants: 1, trays: 1, bench: 'Tunnel' })
  await no(400, 'germinate', { up: 721 })
  await post('germinate', { up: 600 })
  await no(409, 'ready')
  await no(400, 'pot', { plants: 601, trays: 1, bench: 'Tunnel' })
  await no(409, 'pot', { plants: 600, trays: 61, bench: 'Tunnel' })
  assert.equal((await house()).batches[0].trays, 10)
  await post('pot', { plants: 590, trays: 40, bench: 'Tunnel' })
  await no(409, 'sell', { count: 1 })
  await post('ready')
})
await test('losses and sales cannot exceed the plants', async () => {
  await post('loss', { count: 90, why: 'Frost' })
  await no(400, 'sell', { count: 501 })
  await post('sell', { count: 100 })
  assert.equal((await ok('/api/public/available', 'GET', null, out)).plants[0].n, 400)
  await post('sell', { count: 400 })
  assert.equal((await house()).benches.find((b) => b.id === 'Tunnel').used, 0)
})
await test('MCP', async () => { await ok('/api/batches', 'POST', { crop: 'basil', seeds: 10, bench: 'Cold frame', date: '2027-02-01' }); const mcp = await h.mcp(); assert.match((await mcp('jobs_due', {})).content[0].text, /Count germination/) })
await h.screens([['Plan', 'Basil'], ['Settings', 'Webhooks'], ['Glasshouse', 'Due now']], { publicPages: ['/?available'] })
await h.done()
