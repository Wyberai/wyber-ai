import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, cost, scrub } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, T
const out = { cookie: '' }
const body = { name: 'N', plan: 'Small office', title: 'Printer', detail: 'My password is Hunter2 and it fails', phone: '1', email: 'n@example.test' }
const desk = async () => (await ok('/api/desk')).tickets
const act = (b) => ok(`/api/tickets/${T}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/tickets/${T}`, 'POST', b)
const mine = () => ok('/api/public/customer/' + token, 'GET', null, out)

await test('passwords are not kept', async () => {
  assert.equal(scrub('PIN: 1234 and pwd=abc'), 'PIN: [removed] and pwd=[removed]')
  token = (await ok('/api/public/tickets', 'POST', body, out)).token
  assert.ok(!(await mine()).tickets[0].messages[0].body.includes('Hunter2'))
  assert.deepEqual(await ok('/api/public/tickets', 'POST', { ...body, title: 'Wifi' }, out), { sent: true })
})
await test('reply promise by plan', async () => {
  sam = await h.staff()
  T = (await desk()).find((t) => t.title === 'Printer').id
  time = new Date('2027-03-10T18:00:00')
  assert.equal((await desk()).find((t) => t.id === T).late, true)
  await no({ what: 'fixed', cause: 'x' })
  await act({ what: 'reply', body: 'On it' })
  assert.equal((await desk()).find((t) => t.id === T).late, false)
})
await test('remote first, then visit, priced by the quarter hour', async () => {
  assert.equal(cost('Small office', 31), 6000)
  await no({ what: 'visit', date: '2027-03-11' })
  await act({ what: 'remote' })
  await act({ what: 'visit', date: '2027-03-11' })
  await act({ what: 'time', minutes: 20 })
  await act({ what: 'fixed', cause: 'The printer had a new address on the network.' })
  assert.equal((await mine()).tickets.find((t) => t.id === T).total, 4000)
})
await test('still broken reopens it until paid', async () => {
  await ok('/api/public/customer/' + token, 'POST', { what: 'reply', ticket: T, body: 'Still off' }, out)
  assert.equal((await mine()).tickets.find((t) => t.id === T).state, 'working')
  await act({ what: 'fixed', cause: 'Cable replaced.' })
  await act({ what: 'paid' })
  await no({ what: 'paid' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('ticket_queue', {})).content[0].text; assert.ok(t.includes('Wifi') && !t.includes('@')) })
await h.screens([['Admin', 'API keys'], ['Queue', 'Wifi']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
