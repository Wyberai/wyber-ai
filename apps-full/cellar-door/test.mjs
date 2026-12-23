import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, age } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T10:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let red, rare, me, token
const cellar = () => ok('/api/cellar')
const stock = async (w) => (await cellar()).wines.find((x) => x.id === w).stock
const order = (lines, extra = {}, status) => { const body = { name: 'N', email: 'n@example.test', born: '1990-01-01', lines, ...extra }; return status ? refused(status, '/api/public/order', 'POST', body, out) : ok('/api/public/order', 'POST', body, out) }

await test('age is checked to the day', async () => {
  assert.equal(age('2006-03-02', '2027-03-01'), 20)
  const add = (name, extra) => ok('/api/wines', 'POST', { name, grower: 'g', vintage: 2022, style: 'red', grape: 'x', note: 'n', pourer: 'p', price: 1000, stock: 20, ...extra })
  await add('House'); await add('Rare', { allocation: 2 })
  const w = (await cellar()).wines
  red = w.find((x) => x.name === 'House').id; rare = w.find((x) => x.name === 'Rare').id
  await order({ [red]: 1 }, { born: '2006-03-02' }, 403)
})
await test('cases earn a discount; stock cannot run over', async () => {
  assert.equal((await order({ [red]: 12 })).total, 10800)
  await order({ [red]: 9 }, {}, 409)
  assert.equal(await stock(red), 8)
})
await test('allocations are for members, a few each', async () => {
  await order({ [rare]: 1 }, {}, 403)
  me = (await ok('/api/public/join', 'POST', { name: 'M', email: 'm@example.test', born: '1980-01-01', bottles: 3, style: 'red' }, out)).token
  await ok('/api/public/me/' + me, 'POST', { action: 'order', lines: { [rare]: 2 } }, out)
  await refused(409, '/api/public/me/' + me, 'POST', { action: 'order', lines: { [rare]: 1 } }, out)
})
await test('the club pick runs once a month and leaves allocations alone', async () => {
  assert.deepEqual(await ok('/api/club', 'POST', {}), { made: 1, missed: 0 })
  assert.equal((await ok('/api/club', 'POST', {})).made, 0)
  assert.equal(await stock(rare), 18)
  assert.equal(await stock(red), 5)
})
await test('nothing leaves without ID seen', async () => {
  const o = (await cellar()).orders.find((x) => x.name === 'N')
  const move = (body, status) => (status ? refused(status, `/api/orders/${o.id}/move`, 'POST', body) : ok(`/api/orders/${o.id}/move`, 'POST', body))
  await move({ to: 'collected', idSeen: true }, 409)
  await move({ to: 'ready' })
  await move({ to: 'collected' }, 409)
  await move({ to: 'collected', idSeen: true })
  token = (await order({ [red]: 1 })).token
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('cellar_stock', {})).content[0].text.includes('example.test')) })
await h.screens([['Cellar', 'Per member'], ['Settings', 'Webhooks'], ['Orders', 'Members']], { publicPages: ['/?wines', '/?me=' + me, '/?order=' + token] })
await h.done()
