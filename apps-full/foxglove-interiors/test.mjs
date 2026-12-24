import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, R
const out = { cookie: '' }
const body = async () => ({ client: 'C', address: 'One', room: 'Bedroom', love: 'l', budget: 100000, visit: (await ok('/api/public/studio', 'GET', null, out)).visits[0], email: 'c@example.test' })
const office = async () => (await ok('/api/office')).rooms[0]
const act = (b, cookie) => ok(`/api/rooms/${R}`, 'POST', b, cookie ? { cookie } : {})
const no = (b, s = 409) => refused(s, `/api/rooms/${R}`, 'POST', b)
const mine = () => ok('/api/public/room/' + token, 'GET', null, out)
const say = (what, item) => ok('/api/public/room/' + token, 'POST', { what, item }, out)

await test('one visit a day', async () => {
  const b = await body()
  token = (await ok('/api/public/rooms', 'POST', b, out)).token
  await refused(409, '/api/public/rooms', 'POST', b, out)
})
await test('board and lines, hidden until sent', async () => {
  sam = await h.staff()
  R = (await office()).id
  await no({ what: 'send' })
  await no({ what: 'mood', mood: 'm', colours: 'red;background:url(x)' }, 400)
  await act({ what: 'mood', mood: 'Calm', colours: '#112233' }, sam)
  await act({ what: 'item', name: 'Chair', keep: true }, sam)
  await act({ what: 'item', name: 'Bed', supplier: 's', price: 90000 }, sam)
  await act({ what: 'item', name: 'Lamp', supplier: 's', price: 20000 }, sam)
  assert.equal((await mine()).items.length, 0)
  await act({ what: 'send' }, sam)
  const v = await mine()
  assert.deepEqual([v.items.length, v.spend.proposed, v.spend.approved], [3, 110000, 0])
})
await test('only approved lines are ordered', async () => {
  const [, bed, lamp] = (await mine()).items
  await no({ what: 'order', item: bed.id, due: '2027-03-20' })
  await say('yes', bed.id)
  await say('no', lamp.id)
  await no({ what: 'order', item: lamp.id, due: '2027-03-20' })
  await act({ what: 'order', item: bed.id, due: '2027-03-20' }, sam)
  await refused(409, '/api/public/room/' + token, 'POST', { what: 'no', item: bed.id }, out)
  time = new Date('2027-03-25T09:00:00')
  assert.equal((await office()).late, 1)
  await act({ what: 'arrived', item: bed.id }, sam)
  assert.equal((await mine()).state, 'install')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('orders_due', {})).content[0].text; assert.ok(!t.includes('@')) })
await h.screens([['Orders', 'On order'], ['Admin', 'API keys'], ['Rooms', 'One']], { start: '/?admin', publicPages: ['/?room=' + token] })
await h.done()
