import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, kim, token, P
const out = { cookie: '' }
const body = (name, extra) => ({ name, about: 'stress', fee: 2000, kind: 'Individual counselling', safe: 'text', phone: '1', email: 'p@example.test', ...extra })
const ask = async (name, extra) => ok('/api/public/requests', 'POST', body(name, extra), out)
const load = (cookie) => ok('/api/caseload', 'GET', null, { cookie })
const act = (b, cookie = sam) => ok(`/api/people/${P}`, 'POST', b, { cookie })
const see = () => ok('/api/public/me/' + token, 'GET', null, out)

await test('fees on a scale, low places limited, urgency flagged', async () => {
  await refused(400, '/api/public/requests', 'POST', body('x', { fee: 500 }), out)
  const a = await ask('Ann', { about: 'I am not safe tonight' })
  token = a.token
  assert.ok(a.urgent && a.help.includes('116 123'))
  for (let i = 0; i < 4; i++) await ask('L' + i)
  await refused(409, '/api/public/requests', 'POST', body('x'), out)
  await ask('Full fee', { fee: 4000 })
})
await test('only their counsellor sees the file', async () => {
  sam = await h.staff()
  await ok('/api/people', 'POST', { name: 'Kim Staff', email: 'kim@example.test', password: 'long-enough-3' })
  kim = (await h.call('/api/login', 'POST', { email: 'kim@example.test', password: 'long-enough-3' }, { cookie: '' })).cookie
  const first = (await load(sam)).people[0]
  assert.equal(first.name, 'Ann')
  P = first.id
  await act({ what: 'take' })
  await refused(409, `/api/people/${P}`, 'POST', { what: 'take' }, { cookie: kim })
  const seen = (await load(kim)).people.find((p) => p.id === P)
  assert.deepEqual([seen.hidden, seen.about, seen.phone], [true, undefined, undefined])
  await refused(403, `/api/people/${P}`, 'POST', { what: 'session', date: '2027-03-12', time: '10:00' }, { cookie: kim })
})
await test('six sessions then a review', async () => {
  for (let i = 0; i < 6; i++) {
    time = new Date(`2027-04-0${i + 1}T09:00:00`)
    await act({ what: 'session', date: `2027-04-0${i + 1}`, time: '10:00' })
    const s = (await load(sam)).people.find((p) => p.id === P).sessions.at(-1)
    await act({ what: 'mark', session: s.id, result: 'attended', note: 'private words' })
  }
  await refused(409, `/api/people/${P}`, 'POST', { what: 'session', date: '2027-04-20', time: '10:00' }, { cookie: sam })
  await act({ what: 'review', review: 'Six more' })
  await act({ what: 'session', date: '2027-04-20', time: '10:00' })
  const v = await see()
  assert.ok(!JSON.stringify(v).includes('private words'))
  const next = v.sessions.at(-1)
  assert.equal(next.canCancel, true)
  await ok('/api/public/me/' + token, 'POST', { what: 'fee', fee: 3000 }, out)
  assert.equal((await see()).sessions.at(-1).fee, 3000)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('waiting_numbers', {})).content[0].text; assert.ok(t.includes('waiting') && !t.includes('Ann')) })
await h.screens([['Diary', 'Ann'], ['Admin', 'API keys'], ['Caseload', 'Full fee']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
