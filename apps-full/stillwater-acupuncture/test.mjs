import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = (name, extra) => ({ name, born: '1980-01-01', email: name + '@example.test', phone: '1', aim: 'back', date: '2027-03-12', time: '09:00', ...extra })
const see = () => ok('/api/public/me/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/me/' + token, 'POST', b, out)
const act = (b) => ok(`/api/patients/${P}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/patients/${P}`, 'POST', b)
const next = async (date, at) => { await say({ what: 'book', kind: 'Follow up', date, time: '09:00' }); time = new Date(date + 'T12:00:00'); const s = (await see()).sessions.find((x) => x.state === 'booked'); if (at !== undefined) await say({ what: 'score', session: s.id, score: at }); await act({ what: 'done', session: s.id, notes: 'n' }) }

await test('adults only, one time each, flags noted', async () => {
  await refused(409, '/api/public/patients', 'POST', body('kid', { born: '2015-01-01' }), out)
  const r = await ok('/api/public/patients', 'POST', body('ann', { flags: ['pregnant', 'nonsense'] }), out)
  token = r.token
  assert.equal(r.checkFirst, true)
  await refused(409, '/api/public/patients', 'POST', body('bea'), out)
  await refused(409, '/api/public/patients', 'POST', body('ann', { time: '10:15' }), out)
})
await test('no needles until the flags are checked', async () => {
  sam = await h.staff()
  P = (await ok('/api/clinic')).patients[0].id
  const s = (await see()).sessions[0].id
  await say({ what: 'score', session: s, score: 7 })
  time = new Date('2027-03-12T09:00:00')
  await no(409, { what: 'done', session: s, notes: 'n' })
  await act({ what: 'clear', note: 'Spoke with midwife, safe points only' })
  await act({ what: 'done', session: s, notes: 'n', advice: 'Walk daily' })
  await act({ what: 'paid', session: s })
  assert.equal((await see()).sessions[0].advice, 'Walk daily')
})
await test('the review comes after four', async () => {
  await next('2027-03-19', 6); await next('2027-03-26', 6); await next('2027-04-02', 7)
  await refused(409, '/api/public/me/' + token, 'POST', { what: 'book', kind: 'Follow up', date: '2027-04-09', time: '09:00' }, out)
  await act({ what: 'review', outcome: 'Some help, try two more', note: 'n' })
  assert.equal((await see()).reviewAfter, 6)
})
await test('stops when it is not helping', async () => {
  await next('2027-04-09'); await next('2027-04-16')
  await act({ what: 'review', outcome: 'Not helping, stop', note: 'See your GP about the pain' })
  assert.ok((await see()).stopped)
  await refused(409, '/api/public/me/' + token, 'POST', { what: 'book', kind: 'Follow up', date: '2027-04-23', time: '09:00' }, out)
  assert.ok(!('notes' in (await see()).sessions[0]))
  token = (await ok('/api/public/patients', 'POST', body('Zed', { date: '2027-05-05', flags: ['pacemaker'] }), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_times', { date: '2027-05-05' })).content[0].text; assert.ok(t.includes('10:15') && !t.includes('Zed')) })
await h.screens([['Patients', 'Zed'], ['Admin', 'API keys'], ['Diary', 'check first']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
