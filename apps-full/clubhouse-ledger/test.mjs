import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let a, b, f
const club = () => ok('/api/club')
const acct = (m) => ok('/api/members/' + m.id)

await test('subscriptions are raised once a season', async () => {
  await ok('/api/members', 'POST', { name: 'A', email: 'a@example.test', grade: 'Senior' })
  await ok('/api/members', 'POST', { name: 'B', email: 'b@example.test', grade: 'Social' })
  ;[a, b] = (await club()).members
  assert.equal((await ok('/api/subs', 'POST', { season: '2027' })).raised, 2)
  assert.equal((await ok('/api/subs', 'POST', { season: '2027' })).raised, 0)
  assert.equal((await acct(a)).balance, 12000)
})
await test('the bar tab has a limit and bar prices are fixed', async () => {
  await ok(`/api/members/${b.id}/tab`, 'POST', { items: [{ name: 'Pint', qty: 4, price: 1 }] }, as)
  assert.equal((await acct(b)).balance, 4700)
  await refused(409, `/api/members/${b.id}/tab`, 'POST', { items: [{ name: 'Pint', qty: 1 }] }, as)
})
await test('mistakes are reversed, once, by the owner', async () => {
  const e = (await acct(b)).entries[0]
  await refused(403, `/api/entries/${e.id}/reverse`, 'POST', { reason: 'x' }, as)
  await ok(`/api/entries/${e.id}/reverse`, 'POST', { reason: 'wrong member' })
  await refused(409, `/api/entries/${e.id}/reverse`, 'POST', { reason: 'again' })
  assert.equal((await acct(b)).balance, 2500)
})
await test('match fees go to players once', async () => {
  await ok('/api/fixtures', 'POST', { date: '2027-03-06', opponent: 'O', place: 'H' })
  f = (await club()).fixtures[0]
  await ok('/api/public/me/' + a.token, 'POST', { fixture: f.id, answer: 'yes' }, out)
  await refused(409, `/api/fixtures/${f.id}/played`, 'POST', { members: [a.id] })
  time = new Date('2027-03-07T09:00:00')
  await refused(409, '/api/public/me/' + a.token, 'POST', { fixture: f.id, answer: 'no' }, out)
  await ok(`/api/fixtures/${f.id}/played`, 'POST', { members: [a.id, b.id] })
  await refused(409, `/api/fixtures/${f.id}/played`, 'POST', { members: [a.id] })
  assert.deepEqual([(await acct(a)).balance, (await acct(b)).balance], [12800, 2500])
})
await test('payments and reminders move the account on', async () => {
  assert.equal((await ok('/api/remind', 'POST', {})).reminded, 2)
  assert.equal((await ok('/api/remind', 'POST', {})).reminded, 0)
  await ok(`/api/members/${a.id}/pay`, 'POST', { amount: 800, method: 'cash' })
  await ok(`/api/members/${b.id}/pay`, 'POST', { amount: 3000, method: 'bank' })
  assert.deepEqual((await club()).members.map((m) => m.stage), ['part paid', 'settled'])
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('who_owes', {})).content[0].text.includes(a.token)) })
await h.screens([['Fixtures', 'O'], ['Settings', 'Webhooks'], ['Accounts', 'Owed to the club']], { publicPages: ['/?me=' + a.token] })
await h.done()
