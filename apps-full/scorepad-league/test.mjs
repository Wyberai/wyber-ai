import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, roundRobin } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let teams
const league = () => ok('/api/league')
const at = (d) => { time = new Date(d + 'T09:00:00') }
const play = (m, home, away) => ok(`/api/matches/${m.id}/result`, 'POST', { home, away })
const captain = (t, body) => ok('/api/public/team/' + t.token, 'POST', body, out)

await test('every pair meets once, odd numbers included', async () => {
  for (const n of [4, 5]) {
    const all = roundRobin([1, 2, 3, 4, 5].slice(0, n)).flat()
    assert.equal(all.length, n * (n - 1) / 2)
    assert.equal(new Set(all.map((p) => [...p].sort().join())).size, all.length)
  }
})
await test('fixtures once, with enough teams', async () => {
  for (const n of ['A', 'B']) await ok('/api/teams', 'POST', { name: n, captain: n })
  await refused(409, '/api/fixtures', 'POST', { start: '2027-03-01' })
  for (const n of ['C', 'D']) await ok('/api/teams', 'POST', { name: n, captain: n })
  await ok('/api/fixtures', 'POST', { start: '2027-03-01', days: 7 })
  await refused(409, '/api/fixtures', 'POST', { start: '2027-03-01' })
  await refused(409, '/api/teams', 'POST', { name: 'E', captain: 'E' })
  assert.equal((await league()).fixtures.length, 6)
  teams = await ok('/api/teams')
})
await test('one captain reports and the other confirms', async () => {
  const m = (await league()).fixtures[0]
  const home = teams.find((t) => t.id === m.home), away = teams.find((t) => t.id === m.away)
  await captain(home, { match: m.id, action: 'report', home: 2, away: 0 })
  await refused(409, '/api/public/team/' + home.token, 'POST', { match: m.id, action: 'confirm' }, out)
  assert.equal((await league()).table.reduce((a, t) => a + t.played, 0), 0)
  await captain(away, { match: m.id, action: 'dispute', reason: 'It was 2-1' })
  await captain(away, { match: m.id, action: 'confirm' })
  assert.equal((await league()).table[0].points, 3)
})
await test('play-off only after the league, and needs a winner', async () => {
  await refused(409, '/api/playoff', 'POST', { date: '2027-03-01' })
  at('2027-04-01')
  for (const m of (await league()).fixtures.filter((x) => !x.confirmed)) await play(m, 1, 0)
  await ok('/api/playoff', 'POST', { date: '2027-04-01' })
  const semis = (await league()).fixtures.filter((x) => x.stage === 'semi')
  await refused(400, `/api/matches/${semis[0].id}/result`, 'POST', { home: 1, away: 1 })
  await refused(409, '/api/playoff', 'POST', { date: '2027-04-01' })
  for (const m of semis) await play(m, 3, 1)
  await ok('/api/playoff', 'POST', { date: '2027-04-01' })
  const final = (await league()).fixtures.find((x) => x.stage === 'final')
  await ok(`/api/matches/${final.id}/card`, 'POST', { team: final.home, player: 'Sam', colour: 'red' })
  await play(final, 2, 1)
  assert.equal((await league()).champion, final.homeName)
  assert.equal((await league()).discipline[0].points, 3)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('fixtures', {})).content[0].text.includes(teams[0].token)) })
await h.screens([['Fixtures', 'Final'], ['Teams', 'Captain'], ['Settings', 'Webhooks'], ['Table', 'Champions']], { publicPages: ['/?league', '/?team=' + teams[0].token] })
await h.done()
