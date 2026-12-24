import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, decisionDue } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = async (address) => { const c = (await ok('/api/public/studio', 'GET', null, out)).chats[0]; return { client: 'C', address, want: 'w', stage: 'Ideas', budget: 5000000, chat: c.date, time: c.time, email: 'c@example.test' } }
const office = async () => (await ok('/api/office')).projects
const act = (b, cookie) => ok(`/api/projects/${P}`, 'POST', b, cookie ? { cookie } : {})
const no = (b) => refused(409, `/api/projects/${P}`, 'POST', b)
const mine = () => ok('/api/public/project/' + token, 'GET', null, out)

await test('each chat slot is taken once', async () => {
  const first = await body('One')
  token = (await ok('/api/public/projects', 'POST', first, out)).token
  await refused(409, '/api/public/projects', 'POST', { ...first, address: 'Two' }, out)
})
await test('three options go together', async () => {
  sam = await h.staff()
  P = (await office())[0].id
  await act({ what: 'option', title: 'Small', words: 'w', build: 3000000 }, sam)
  await no({ what: 'send' })
  assert.equal((await mine()).options.length, 0)
  await act({ what: 'option', title: 'Middle', words: 'w', build: 5000000 }, sam)
  await act({ what: 'option', title: 'Large', words: 'w', build: 9000000 }, sam)
  await no({ what: 'option', title: 'Four', words: 'w', build: 1 })
  await no({ what: 'submit', date: '2027-03-10' })
  await act({ what: 'send' }, sam)
  const v = await mine()
  assert.equal(v.email, undefined)
  await ok('/api/public/project/' + token, 'POST', { what: 'choose', option: v.options[0].id }, out)
  await refused(409, '/api/public/project/' + token, 'POST', { what: 'choose', option: v.options[1].id }, out)
})
await test('the eight week clock', async () => {
  assert.equal(decisionDue('2027-03-10'), '2027-05-05')
  await act({ what: 'submit', date: '2027-03-10' }, sam)
  time = new Date('2027-05-06T09:00:00')
  assert.equal((await office())[0].overdue, true)
  await act({ what: 'decision', decision: 'Refused' }, sam)
  assert.equal((await mine()).state, 'drawing')
  await act({ what: 'submit', date: '2027-05-06' }, sam)
  await act({ what: 'decision', decision: 'Approved' }, sam)
  assert.equal((await mine()).state, 'approved')
})
await test('fees fall due when the stage ends', async () => {
  await act({ what: 'fee', name: 'Drawings', amount: 200000 }, sam)
  const f = (await mine()).fees[0]
  await no({ what: 'paid', fee: f.id })
  await act({ what: 'done', fee: f.id }, sam)
  await act({ what: 'paid', fee: f.id }, sam)
  assert.ok((await mine()).fees[0].paid)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('planning_clock', {})).content[0].text; assert.ok(!t.includes('@')) })
await h.screens([['Fees', 'Total owing'], ['Admin', 'API keys'], ['Projects', 'One']], { start: '/?admin', publicPages: ['/?project=' + token] })
await h.done()
