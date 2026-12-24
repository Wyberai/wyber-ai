import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, weeks } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, kim, token, F
const out = { cookie: '' }
const body = (name, due) => ({ name, due, chat: '2027-03-20', phone: '1', email: 'f@example.test' })
const ask = async (name, due = '2027-07-10') => (await ok('/api/public/families', 'POST', body(name, due), out)).token
const load = (cookie) => ok('/api/caseload', 'GET', null, { cookie })
const id_ = async (name) => (await load(sam)).families.find((f) => f.name === name).id
const act = (b, cookie = sam) => ok(`/api/families/${F}`, 'POST', b, { cookie })
const see = () => ok('/api/public/family/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/family/' + token, 'POST', b, out)

await test('weeks counted from the due date', async () => {
  assert.deepEqual([weeks('2027-03-10', '2027-03-10'), weeks('2027-07-10', '2027-03-10')], [40, 22])
  await refused(400, '/api/public/families', 'POST', body('x', '2028-06-01'), out)
})
await test('three births a month per midwife', async () => {
  token = await ask('Ann')
  for (const n of ['B', 'C', 'D']) await ask(n)
  sam = await h.staff()
  await ok('/api/people', 'POST', { name: 'Kim Staff', email: 'kim@example.test', password: 'long-enough-3' })
  kim = (await h.call('/api/login', 'POST', { email: 'kim@example.test', password: 'long-enough-3' }, { cookie: '' })).cookie
  for (const n of ['Ann', 'B', 'C']) { F = await id_(n); await act({ what: 'take' }) }
  F = await id_('D')
  await refused(409, `/api/families/${F}`, 'POST', { what: 'take' }, { cookie: sam })
  await act({ what: 'take' }, kim)
  F = await id_('Ann')
  const hidden = (await load(kim)).families.find((f) => f.id === F)
  assert.deepEqual([hidden.hidden, hidden.phone], [true, undefined])
  await refused(403, `/api/families/${F}`, 'POST', { what: 'close' }, { cookie: kim })
})
await test('visits, private notes and shared advice', async () => {
  await act({ what: 'visit', date: '2027-03-15', time: '10:00', kind: 'Antenatal visit' })
  await refused(409, `/api/families/${F}`, 'POST', { what: 'visit', date: '2027-03-15', time: '10:00', kind: 'Home visit' }, { cookie: sam })
  const v = (await see()).visits[0]
  await refused(409, `/api/families/${F}`, 'POST', { what: 'done', visit: v.id, notes: 'n' }, { cookie: sam })
  time = new Date('2027-03-15T12:00:00')
  await act({ what: 'done', visit: v.id, notes: 'private clinical', advice: 'Rest more' })
  const seen = await see()
  assert.equal(seen.visits[0].advice, 'Rest more')
  assert.ok(!JSON.stringify(seen).includes('private clinical'))
})
await test('urgent signs say ring now', async () => {
  const r = await say({ what: 'worry', signs: ['Bleeding'] })
  assert.ok(r.answer.startsWith('Ring 999'))
  await refused(400, '/api/public/family/' + token, 'POST', { what: 'worry' }, out)
  await say({ what: 'plan', plan: 'At home, lights low' })
  await act({ what: 'born', date: '2027-03-15' })
  assert.equal((await see()).state, 'born')
  token = await ask('Zed', '2027-09-01')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('due_months', {})).content[0].text; assert.ok(t.includes('2027-07') && !t.includes('Ann')) })
await h.screens([['Diary', 'No visits booked'], ['Admin', 'API keys'], ['Families', 'Zed']], { start: '/?admin', publicPages: ['/?family=' + token] })
await h.done()
