import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, backOn } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token
const out = { cookie: '' }
const body = (name, date = '2027-03-12') => ({ name, address: name + ' St', kind: 'Homes', round: 5, date, weekly: true, phone: '1', email: 'l@example.test' })
const join = async (name, date) => (await ok('/api/public/accounts', 'POST', body(name, date), out)).token
const house = () => ok('/api/house')
const bag = async (name) => (await house()).bags.find((b) => b.name === name).id
const act = async (name, b) => ok(`/api/bags/${await bag(name)}`, 'POST', b, { cookie: sam })
const no = async (name, b) => refused(409, `/api/bags/${await bag(name)}`, 'POST', b)
const see = () => ok('/api/public/linen/' + token, 'GET', null, out)

await test('two working days, eight stops a van', async () => {
  assert.equal(backOn('2027-03-12'), '2027-03-16')
  token = await join('Ann')
  for (let i = 0; i < 7; i++) await join('N' + i)
  await refused(409, '/api/public/accounts', 'POST', body('x'), out)
})
await test('counted in, counted back, shortages explained', async () => {
  sam = await h.staff()
  await no('Ann', { what: 'collect', counts: { Towel: 4 } })
  time = new Date('2027-03-12T10:00:00')
  await refused(400, `/api/bags/${await bag('Ann')}`, 'POST', { what: 'collect', counts: {} })
  await act('Ann', { what: 'collect', counts: { Towel: 4, Napkin: 10 } })
  await no('Ann', { what: 'pack', counts: { Towel: 3, Napkin: 10 } })
  await refused(400, `/api/bags/${await bag('Ann')}`, 'POST', { what: 'pack', counts: { Towel: 5 } })
  await act('Ann', { what: 'pack', counts: { Towel: 3, Napkin: 10 }, note: 'One towel torn, set aside' })
  assert.equal((await see()).bags[0].total, 760)
})
await test('weekly repeats, invoiced once', async () => {
  await act('Ann', { what: 'deliver' })
  assert.deepEqual((await see()).bags.map((b) => b.collect), ['2027-03-19', '2027-03-12'])
  const u = (await house()).unbilled[0]
  assert.equal(u.total, 760)
  await ok('/api/invoices', 'POST', { account: u.id }, { cookie: sam })
  await refused(409, '/api/invoices', 'POST', { account: u.id })
  const i = (await house()).invoices[0]
  await ok(`/api/invoices/${i.id}/paid`, 'POST', {}, { cookie: sam })
  assert.ok((await see()).invoices[0].paid)
})
await test('missed stops move on, and customers can stop', async () => {
  await act('N0', { what: 'miss' })
  assert.equal((await house()).bags.find((b) => b.name === 'N0').collect, '2027-03-19')
  const v = await ok('/api/public/linen/' + token, 'POST', { what: 'stop' }, out)
  assert.equal(v.bags.length, 1)
  token = await join('Zed', '2027-03-26')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('van_dates', {})).content[0].text; assert.ok(t.includes('Friday round') && !t.includes('Ann')) })
await h.screens([['Invoices', 'BL-201'], ['Admin', 'API keys'], ['Van and wash', 'Zed']], { start: '/?admin', publicPages: ['/?linen=' + token] })
await h.done()
