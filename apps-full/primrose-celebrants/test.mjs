import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = { names: 'A and B', kind: 'Wedding ceremony', date: '2027-06-12', place: 'p', phone: '1', email: 'a@example.test' }
const diary = async () => (await ok('/api/diary')).ceremonies
const act = (b, cid = C) => ok(`/api/ceremonies/${cid}`, 'POST', b, { cookie: sam })
const no = (b, cid = C) => refused(409, `/api/ceremonies/${cid}`, 'POST', b)
const mine = () => ok('/api/public/ceremony/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/ceremony/' + token, 'POST', b, out)

await test('a date is held by the deposit, one a day', async () => {
  token = (await ok('/api/public/ceremonies', 'POST', body, out)).token
  await ok('/api/public/ceremonies', 'POST', { ...body, names: 'C and D' }, out)
  sam = await h.staff()
  const [a, b] = (await diary()).map((c) => c.id)
  C = a
  await no({ what: 'draft', body: 'x' })
  for (const c of [a, b]) await act({ what: 'quote', fee: 60000, deposit: 15000 }, c)
  await act({ what: 'payment', amount: 15000 })
  await no({ what: 'payment', amount: 15000 }, b)
  await refused(409, '/api/public/ceremonies', 'POST', { ...body, names: 'E' }, out)
  await refused(400, `/api/ceremonies/${a}`, 'POST', { what: 'payment', amount: 99999999 })
})
await test('stories, drafts and approval', async () => {
  await say({ what: 'stories', met: 'At a bus stop', avoid: 'Ex' })
  await act({ what: 'draft', body: 'One' })
  await say({ what: 'comment', n: 1, comment: 'Less formal' })
  await act({ what: 'draft', body: 'Two' })
  await refused(409, '/api/public/ceremony/' + token, 'POST', { what: 'approve', n: 1 }, out)
  assert.equal((await say({ what: 'approve', n: 2 })).approved, 2)
  await no({ what: 'draft', body: 'Three' })
  await refused(409, '/api/public/ceremony/' + token, 'POST', { what: 'stories', met: 'x' }, out)
})
await test('balance before the day, done only when paid', async () => {
  time = new Date('2027-06-01T09:00:00')
  assert.equal((await diary()).find((c) => c.id === C).balanceLate, true)
  time = new Date('2027-06-12T18:00:00')
  await no({ what: 'done' })
  await act({ what: 'payment', amount: 45000 })
  await act({ what: 'done' })
  assert.equal((await mine()).state, 'done')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('date_free', { date: '2027-09-01' })).content[0].text; assert.ok(t.includes('true')) })
await h.screens([['Admin', 'API keys'], ['Diary', 'C and D']], { start: '/?admin', publicPages: ['/?ours=' + token] })
await h.done()
