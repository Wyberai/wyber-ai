import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, streak } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, R
const out = { cookie: '' }
const join = async (name, pace = 'Steady') => (await ok('/api/public/runners', 'POST', { name, pace, ice: 'x', email: `${name}@example.test` }, out)).token
const hut = () => ok('/api/hut')
const see = () => ok('/api/public/me/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/me/' + token, 'POST', b, out)
const act = (b) => ok(`/api/runs/${R.id}`, 'POST', b, { cookie: sam })

await test('streaks count weeks in a row', async () => {
  assert.equal(streak(['2027-03-02', '2027-03-09'], '2027-03-10'), 2)
  assert.equal(streak(['2027-02-23', '2027-03-09'], '2027-03-10'), 1)
  assert.equal(streak(['2027-03-02'], '2027-03-10'), 1)
})
await test('sign up, move group, groups fill', async () => {
  R = (await hut()).runs[0]
  token = await join('Ann')
  await say({ run: R.id, pace: 'Fast' })
  await say({ run: R.id, pace: 'Steady' })
  assert.equal((await see()).runs[0].mine, 'Steady')
  for (let i = 0; i < 14; i++) await ok('/api/public/me/' + await join('S' + i), 'POST', { run: R.id, pace: 'Steady' }, out)
  await refused(409, '/api/public/me/' + await join('Late'), 'POST', { run: R.id, pace: 'Steady' }, out)
})
await test('no back runner, no start', async () => {
  sam = await h.staff()
  const me = (await hut()).runs[0].people.find((p) => p.name === 'Ann').runner
  await refused(409, `/api/runs/${R.id}`, 'POST', { what: 'here', runner: me, here: true })
  time = new Date(R.date + 'T18:40:00')
  await refused(409, `/api/runs/${R.id}`, 'POST', { what: 'here', runner: me, here: true })
  await act({ what: 'lead', pace: 'Steady', role: 'back', name: 'Priti' })
  await act({ what: 'here', runner: me, here: true })
  const v = await see()
  assert.deepEqual([v.total, v.streak], [1, 1])
  await say({ run: R.id, what: 'out' })
  assert.equal((await see()).runs[0].mine, 'Steady')
})
await test('cancelled runs, weekly repeats', async () => {
  R = (await hut()).runs[1]
  await say({ run: R.id, pace: 'Steady' })
  await act({ what: 'cancel', why: 'Flooded' })
  await refused(409, '/api/public/me/' + token, 'POST', { run: R.id, pace: 'Fast' }, out)
  await ok('/api/runs', 'POST', { title: 'Zed loop', date: '2027-03-13', time: '08:00', weeks: 3 }, { cookie: sam })
  assert.equal((await hut()).runs.filter((r) => r.title === 'Zed loop').length, 3)
  token = await join('Zed')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('next_runs', {})).content[0].text; assert.ok(t.includes('Zed loop') && !t.includes('Ann')) })
await h.screens([['Runners', 'Zed'], ['Admin', 'API keys'], ['Runs', 'Zed loop']], { start: '/?admin', publicPages: ['/?run=' + token] })
await h.done()
