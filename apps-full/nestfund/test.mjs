import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, split, settle } from './app.mjs'

let time = new Date('2027-01-31T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let m, b
const home = () => ok('/api/home')
const bal = async () => (await home()).members.map((x) => x.balance)

await test('splits add up and settling squares everyone', async () => {
  const s = split(1000, [{ id: 'a', share: 1 }, { id: 'b', share: 1 }, { id: 'c', share: 1 }])
  assert.deepEqual(s.map((x) => x.amount), [334, 333, 333])
  assert.deepEqual(settle([{ id: 'a', balance: 666 }, { id: 'b', balance: -333 }, { id: 'c', balance: -333 }]).map((x) => x.amount), [333, 333])
})
await test('paying fixes the split and schedules the next bill', async () => {
  for (const name of ['A', 'B']) await ok('/api/members', 'POST', { name, share: name === 'A' ? 2 : 1 })
  m = (await home()).members
  await ok('/api/bills', 'POST', { name: 'Rent', amount: 90000, due: '2027-01-31', every: 1 })
  b = (await home()).bills[0].id
  await ok(`/api/bills/${b}/pay`, 'POST', { member: m[0].id })
  await refused(409, `/api/bills/${b}/pay`, 'POST', { member: m[0].id })
  assert.deepEqual(await bal(), [30000, -30000])
  assert.equal((await home()).bills.find((x) => !x.paid_on).due, '2027-02-28')
  await ok('/api/members/' + m[1].id, 'PATCH', { share: 2 })
  assert.deepEqual(await bal(), [30000, -30000])
})
await test('a queried bill moves no money until resolved', async () => {
  await ok(`/api/bills/${b}/dispute`, 'POST', { reason: 'Wrong month' })
  assert.deepEqual(await bal(), [0, 0])
  await ok(`/api/bills/${b}/resolve`, 'POST', {})
  await refused(409, `/api/bills/${b}/remove`, 'POST', {})
})
await test('transfers square up before someone moves out', async () => {
  await refused(409, '/api/members/' + m[1].id, 'PATCH', { active: false })
  await ok('/api/transfers', 'POST', { from: m[1].id, to: m[0].id, amount: 30000 })
  assert.deepEqual((await home()).settle, [])
})
await test('a pot cannot go below nothing', async () => {
  await ok('/api/pots', 'POST', { name: 'Trip', goal: 1000 })
  const p = (await home()).pots[0].id
  await ok(`/api/pots/${p}/move`, 'POST', { member: m[0].id, amount: 500 })
  await refused(409, `/api/pots/${p}/move`, 'POST', { member: m[0].id, amount: -600 })
})
await test('MCP', async () => { await ok('/api/bills', 'POST', { name: 'Water', amount: 100, due: '2027-02-05' }); const mcp = await h.mcp(); assert.match((await mcp('bills_due', {})).content[0].text, /Water/) })
await h.screens([['Balances', 'All square'], ['Pots', 'Trip'], ['Settings', 'Webhooks'], ['Bills', 'Rent']])
await h.done()
