import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, rate } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, T, S
const out = { cookie: '' }
const q = (arrive, leave) => ({ arrive, leave, guests: 2 })
const free = (a, b) => ok('/api/public/free?' + new URLSearchParams(q(a, b)), 'GET', null, out)
const body = (name, a, b) => ({ ...q(a, b), tree: T, name, phone: '1', email: 'g@example.test' })
const book = async (name, a, b) => (await ok('/api/public/stays', 'POST', body(name, a, b), out)).token
const see = () => ok('/api/public/stay/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/stay/' + token, 'POST', b, out)
const lodge = () => ok('/api/lodge')
const act = (b) => ok(`/api/stays/${S}`, 'POST', b, { cookie: sam })

await test('weekend and summer rates, two nights at weekends', async () => {
  assert.deepEqual([rate(10000, '2027-03-10'), rate(10000, '2027-03-13'), rate(10000, '2027-07-10')], [10000, 12000, 15000])
  await refused(400, '/api/public/free?arrive=2027-04-03&leave=2027-04-04', 'GET', null, out)
  const list = await free('2027-04-12', '2027-04-14')
  assert.equal(list.length, 6)
  T = list.find((t) => t.name === 'Owl Box').id
  token = await book('Ann', '2027-04-12', '2027-04-14')
  await refused(409, '/api/public/stays', 'POST', body('Bo', '2027-04-13', '2027-04-15'), out)
  await book('Bo', '2027-04-14', '2027-04-16')
})
await test('refunds step down with notice', async () => {
  sam = await h.staff()
  S = (await lodge()).stays.find((s) => s.name === 'Ann').id
  await act({ what: 'payment', amount: 30000 })
  assert.equal((await see()).refund, 30000)
  time = new Date('2027-03-20T09:00:00')
  assert.equal((await see()).refund, 15000)
  assert.equal((await say({ what: 'cancel' })).paid, 15000)
  assert.ok((await free('2027-04-12', '2027-04-14')).some((t) => t.id === T))
})
await test('code on the day, once paid in full', async () => {
  token = await book('Cy', '2027-04-19', '2027-04-21')
  S = (await lodge()).stays.find((s) => s.name === 'Cy').id
  await say({ what: 'baskets', baskets: 2 })
  await act({ what: 'payment', amount: 30000 })
  time = new Date('2027-04-19T15:00:00')
  assert.equal((await see()).code, null)
  await refused(409, '/api/public/stay/' + token, 'POST', { what: 'baskets', baskets: 4 }, out)
  await act({ what: 'payment', amount: 2800 })
  assert.match((await see()).code, /^\d{4}$/)
  time = new Date('2027-04-20T09:00:00')
  assert.equal((await lodge()).baskets.length, 1)
  await refused(409, `/api/stays/${S}`, 'POST', { what: 'cleaned' })
  time = new Date('2027-04-21T11:00:00')
  await act({ what: 'out' })
  await act({ what: 'cleaned' })
  token = await book('Zed', '2027-05-10', '2027-05-12')
})
await test('closing a tree', async () => {
  assert.equal((await ok(`/api/trees/${T}`, 'POST', { closed: 'new ladder' }, { cookie: sam })).affected, 1)
  assert.ok(!(await free('2027-06-07', '2027-06-09')).some((t) => t.id === T))
  await ok(`/api/trees/${T}`, 'POST', { closed: '' }, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_trees', { arrive: '2027-09-06', leave: '2027-09-08' })).content[0].text; assert.ok(t.includes('Oak Nest') && !t.includes('@')) })
await h.screens([['Round', 'Owl Box'], ['Admin', 'API keys'], ['Stays', 'Zed']], { start: '/?admin', publicPages: ['/?tree=' + token] })
await h.done()
