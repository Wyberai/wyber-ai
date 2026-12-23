import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, T
const out = { cookie: '' }
const add = async (child, subject = 'Maths', stage = 'Primary') => { const a = await ok('/api/public/agency', 'GET', null, out); return (await ok('/api/public/pupils', 'POST', { child, parent: 'P', subject, stage, assess: a.days[0], phone: '1', email: `${child}@example.test` }, out)).token }
const centre = () => ok('/api/centre')
const get_ = async (child) => (await centre()).pupils.find((p) => p.child === child)
const act = async (child, body, cookie) => ok(`/api/pupils/${(await get_(child)).id}`, 'POST', body, cookie ? { cookie } : {})
const no = async (status, child, body) => refused(status, `/api/pupils/${(await get_(child)).id}`, 'POST', body)
const mine = () => ok('/api/public/pupil/' + token, 'GET', null, out)

await test('three assessments a day', async () => {
  for (const c of ['a', 'b', 'c', 'd', 'e']) { const t = await add(c, 'Maths', c === 'e' ? 'Exam' : 'Primary'); if (c === 'a') token = t }
  assert.equal(new Set((await centre()).pupils.map((p) => p.assess)).size, 2)
})
await test('groups are alike and three at most', async () => {
  sam = await h.staff()
  await no(409, 'a', { what: 'match', teacher: 'x', slot: 'Mon 16:00' })
  for (const c of ['a', 'b', 'c', 'd', 'e']) await act(c, { what: 'assessed', finding: 'f', goal: 'g' }, sam)
  T = (await get_('a')).options[0]
  const pick = { what: 'match', teacher: T.teacher, slot: T.slot }
  for (const c of ['a', 'b', 'c']) await act(c, pick, sam)
  await no(409, 'd', pick)
  await no(409, 'e', pick)
  await no(409, 'd', { ...pick, slot: 'Fri 03:00' })
  const other = (await get_('d')).options[0]
  await act('d', { what: 'match', teacher: other.teacher, slot: other.slot, alone: true })
  assert.equal((await get_('d')).fee, 3400)
  assert.ok(!(await get_('e')).options.some((o) => o.slot === T.slot || o.slot === other.slot))
})
await test('parents see only what is sent', async () => {
  time = new Date('2027-03-20T12:00:00')
  await no(409, 'a', { what: 'report', month: '2027-03', words: 'x' })
  await no(409, 'a', { what: 'session', date: '2027-03-22', covered: 'x', confidence: 3 })
  await act('a', { what: 'session', date: '2027-03-15', covered: 'Private working note', confidence: 2, attended: true }, sam)
  await act('a', { what: 'report', month: '2027-03', words: 'Speaks up more.' }, sam)
  assert.equal((await mine()).reports.length, 0)
  await act('a', { what: 'send', month: '2027-03' }, sam)
  const v = await mine()
  assert.deepEqual([v.reports[0].words, v.reports[0].n, v.reports[0].total], ['Speaks up more.', 1, 2000])
  assert.ok(!JSON.stringify(v).includes('Private working note'))
  await no(409, 'a', { what: 'report', month: '2027-03', words: 'changed' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('open_slots', { subject: 'Reading', stage: 'Primary' })).content[0].text; assert.ok(t.includes('Teacher B') && !t.includes('@')) })
await h.screens([['Learners', 'Maths'], ['Admin', 'Teachers'], ['Matching', 'Matching']], { start: '/?admin', publicPages: ['/?family=' + token] })
await h.done()
