import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T15:30:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, A, B
const out = { cookie: '' }
const body = (child, extra) => ({ child, born: '2020-05-01', school: 's', days: ['Wed', 'Fri'], parent: 'Sara', email: 'p@example.test', phone: '1', ...extra })
const see = () => ok('/api/public/family/' + token, 'GET', null, out)
const say = (b, t = token) => ok('/api/public/family/' + t, 'POST', b, out)
const form = { what: 'form', medical: 'Peanuts', collectors: 'Sara Grant\nJo Grant', password: 'conker' }
const act = (b, cid = A) => ok(`/api/children/${cid}`, 'POST', b, { cookie: sam })
const no = (status, b, cid = A) => refused(status, `/api/children/${cid}`, 'POST', b)

await test('ages 4 to 11', async () => {
  await refused(409, '/api/public/interest', 'POST', body('x', { born: '2010-01-01' }), out)
  await refused(400, '/api/public/interest', 'POST', body('x', { days: ['Sun'] }), out)
  token = (await ok('/api/public/interest', 'POST', body('Ann'), out)).token
})
await test('no place without the family form', async () => {
  sam = await h.staff()
  A = (await ok('/api/club')).children[0].id
  await no(409, { what: 'place' })
  await say(form)
  await act({ what: 'place' })
  assert.equal((await ok('/api/club')).spaces.Wed, 23)
})
await test('collection by the list or the password, late after six', async () => {
  await no(409, { what: 'out', collector: 'Sara Grant' })
  await act({ what: 'in' })
  await no(409, { what: 'in' })
  await no(409, { what: 'out', collector: 'A Stranger', password: 'guess' })
  time = new Date('2027-03-10T18:20:00')
  await act({ what: 'out', collector: 'jo grant' })
  const v = await see()
  assert.deepEqual([v.bill.sessions, v.bill.late, v.bill.total], [1, 500, 2300])
})
await test('away days and a sibling discount', async () => {
  await refused(400, '/api/public/family/' + token, 'POST', { what: 'away', date: '2027-03-11' }, out)
  await say({ what: 'away', date: '2027-03-12' })
  assert.equal((await see()).bill.total, 4100)
  time = new Date('2027-03-17T15:30:00')
  const second = (await ok('/api/public/interest', 'POST', body('Bea'), out)).token
  await say(form, second)
  B = (await ok('/api/club')).children.find((c) => c.child === 'Bea').id
  await act({ what: 'place' }, B); await act({ what: 'in' }, B)
  await act({ what: 'out', collector: 'Uncle', password: 'conker' }, B)
  assert.equal((await ok('/api/public/family/' + second, 'GET', null, out)).bill.total, 1620)
  await act({ what: 'paid' }, B)
  await no(409, { what: 'paid' }, B)
})
await test('leaving clears the sensitive details', async () => {
  await act({ what: 'leave' })
  const v = await see()
  assert.deepEqual([v.medical, v.collectors, v.password], ['', [], ''])
  await refused(409, '/api/public/family/' + token, 'POST', form, out)
  token = (await ok('/api/public/interest', 'POST', body('Zed'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('club_spaces', {})).content[0].text; assert.ok(t.includes('Wed') && !t.includes('Bea')) })
await h.screens([['Children', 'Bea'], ['Admin', 'API keys'], ['Register', 'Bea']], { start: '/?admin', publicPages: ['/?family=' + token] })
await h.done()
