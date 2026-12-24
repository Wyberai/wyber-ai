import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let fold, order, rep
const roastery = () => ok('/api/roastery')
const beans = async () => (await roastery()).coffees.find((c) => c.id === fold)
const who = { name: 'N', email: 'n@example.test', address: 'a' }

await test('roasting uses green beans and makes whole bags', async () => {
  fold = (await roastery()).coffees.find((c) => c.name === 'Morning Fold').id
  await refused(400, '/api/roasts', 'POST', { coffee: fold, green: 1000, out: 990 })
  await refused(409, '/api/roasts', 'POST', { coffee: fold, green: 90000, out: 75000 })
  assert.deepEqual(await ok('/api/roasts', 'POST', { coffee: fold, green: 1200, out: 1020 }), { bags: 4, loss: 15 })
  assert.equal((await beans()).green_g, 28800)
})
await test('orders wait for stock, then take the oldest roast', async () => {
  order = (await ok('/api/public/order', 'POST', { coffee: fold, bags: 6, ...who }, out)).token
  const o = (await roastery()).orders[0]
  await refused(409, `/api/orders/${o.id}/send`, 'POST', {})
  assert.equal((await roastery()).plan[0].roastGrams, 600)
  time = new Date('2027-03-05T09:00:00')
  await ok('/api/roasts', 'POST', { coffee: fold, green: 1200, out: 1020 })
  await ok(`/api/orders/${o.id}/send`, 'POST', {})
  assert.equal((await ok('/api/public/order/' + order, 'GET', null, out)).roasted, '2027-03-01, 2027-03-05')
  assert.equal((await beans()).bags, 2)
})
await test('stale bags are not sold as fresh', async () => {
  time = new Date('2027-04-10T09:00:00')
  assert.equal((await beans()).bags, 0)
  assert.equal((await beans()).stage, 'roasting soon')
})
await test('repeats raise orders without piling up', async () => {
  rep = (await ok('/api/public/repeat', 'POST', { coffee: fold, bags: 1, weeks: 2, ...who }, out)).token
  const n = async () => (await roastery()).orders.filter((o) => o.state === 'waiting').length
  assert.equal(await n(), 1)
  time = new Date('2027-06-01T09:00:00')
  assert.equal(await n(), 2)
  assert.equal(await n(), 2)
})
await test('the drinker skips, pauses and stops', async () => {
  const send = (action) => ok('/api/public/repeat/' + rep, 'POST', { action }, out)
  const before = (await ok('/api/public/repeat/' + rep, 'GET', null, out)).next
  assert.ok((await send('skip')).next > before)
  assert.equal((await send('pause')).state, 'paused')
  assert.equal((await send('resume')).state, 'on')
  await send('stop')
  await refused(409, '/api/public/repeat/' + rep, 'POST', { action: 'resume' }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('stock', {})).content[0].text.includes('greenGrams')) })
await h.screens([['Beans', 'Roast log'], ['Settings', 'Webhooks'], ['Roastery', 'Roast next']], { publicPages: ['/?shop', '/?order=' + order, '/?repeat=' + rep] })
await h.done()
