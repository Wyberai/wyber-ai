import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T08:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, other, laser, lathe
const out = { cookie: '' }
const join = async (name, plan, date = '2027-03-11') => (await ok('/api/public/members', 'POST', { name, plan, machine: laser, date, phone: '1', email: `${name}@example.test` }, out)).token
const floor = () => ok('/api/floor')
const see = (t = token) => ok('/api/public/bench/' + t, 'GET', null, out)
const say = (b, t = token) => ok('/api/public/bench/' + t, 'POST', b, out)
const no = (b, t = token) => refused(409, '/api/public/bench/' + t, 'POST', b, out)
const member = async (name) => (await floor()).members.find((m) => m.name === name).id
const pay = async (name) => ok(`/api/members/${await member(name)}`, 'POST', { what: 'paid' }, { cookie: sam })
const book = (hour, date = '2027-03-11') => ({ what: 'book', machine: laser, date, hour })

await test('induction and payment come first', async () => {
  const m = (await ok('/api/public/space', 'GET', null, out)).machines
  laser = m.find((x) => x.name === 'Laser cutter').id; lathe = m.find((x) => x.name === 'Wood lathe').id
  token = await join('Ann', 'Full member'); other = await join('Bob', 'Evening member')
  sam = await h.staff()
  await no(book(10))
  await pay('Ann'); await pay('Bob')
  await no(book(10))
  const i = (await floor()).inductions
  await refused(409, `/api/inductions/${i[0].id}`, 'POST', { passed: true })
  time = new Date('2027-03-11T08:00:00')
  for (const x of i) await ok(`/api/inductions/${x.id}`, 'POST', { passed: true }, { cookie: sam })
})
await test('hours follow the plan, one per machine', async () => {
  await say(book(10))
  await no(book(10), other)
  await say(book(19), other)
  const free = await ok(`/api/public/bench/${other}/free?machine=${laser}&date=2027-03-11`, 'GET', null, out)
  assert.deepEqual(free, [18, 20])
  await no({ what: 'book', machine: lathe, date: '2027-03-11', hour: 11 })
  await no(book(10, '2027-04-20'))
})
await test('four ahead at most, cancel only your own', async () => {
  for (const hr of [11, 12, 13]) await say(book(hr))
  await no(book(14))
  const mine = (await see()).slots[0]
  await refused(404, '/api/public/bench/' + other, 'POST', { what: 'cancel', slot: mine.id }, out)
  await say({ what: 'cancel', slot: mine.id })
  assert.equal((await see()).slots.length, 3)
})
await test('a fault takes the machine out', async () => {
  await say({ what: 'fault', machine: laser, problem: 'Lens cracked' }, other)
  await no(book(14))
  await ok(`/api/machines/${laser}/fixed`, 'POST', {}, { cookie: sam })
  await say(book(14))
  await ok(`/api/members/${await member('Bob')}`, 'POST', { what: 'end' }, { cookie: sam })
  assert.equal((await see(other)).slots.length, 0)
  token = await join('Zed', 'Day pass', '2027-03-20')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('machines', {})).content[0].text; assert.ok(t.includes('Metal mill') && !t.includes('Ann')) })
await h.screens([['Members', 'Zed'], ['Admin', 'API keys'], ['Floor', 'Zed']], { start: '/?admin', publicPages: ['/?bench=' + token] })
await h.done()
