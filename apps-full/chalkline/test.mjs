import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T18:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let T, P, token
const out = { cookie: '' }
const club = () => ok('/api/club')
const session = async (date) => (await ok('/api/sessions_', 'POST', { team: T, date, what: 'Training' })).id
const mark = (s, state) => ok(`/api/register/${s}`, 'POST', { player: P, state })

await test('teams and players', async () => {
  await ok('/api/teams', 'POST', { name: 'U12' })
  await refused(409, '/api/teams', 'POST', { name: 'U12' })
  T = (await club()).teams[0].id
  await ok('/api/players', 'POST', { team: T, name: 'Amara', medical: 'Inhaler' })
  const p = (await club()).players[0]
  P = p.id; token = p.token
  assert.equal(await session('2027-03-10'), await session('2027-03-10'))
})
await test('attendance and three in a row', async () => {
  await mark(await session('2027-03-01'), 'present')
  for (const d of ['2027-03-03', '2027-03-05', '2027-03-08']) await mark(await session(d), 'absent')
  const p = (await club()).players[0]
  assert.deepEqual([p.rate, p.missedRunning], [25, 3])
  await refused(409, `/api/register/${await session('2027-03-20')}`, 'POST', { player: P, state: 'present' })
})
await test('families say they are away', async () => {
  const v = await ok('/api/public/player/' + token, 'GET', null, out)
  const s = v.sessions.find((x) => x.date === '2027-03-20')
  await refused(400, '/api/public/player/' + token, 'POST', { session: s.id, away: true }, out)
  const after = await ok('/api/public/player/' + token, 'POST', { session: s.id, away: true, reason: 'Dentist' }, out)
  assert.equal(after.sessions.find((x) => x.id === s.id).state, 'absent')
  assert.equal(JSON.stringify(after).includes('Inhaler'), false)
  assert.equal((await ok('/api/register/' + s.id)).players[0].reason, 'Dentist')
  await refused(404, '/api/public/player/' + token, 'POST', { session: await session('2027-03-01'), away: false }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('next_session_absences', {})).content[0].text.includes('Dentist')) })
await h.screens([['Squad', 'Worth a call'], ['Me⚙', 'home screen'], ['Register', 'New session']], { publicPages: ['/?player=' + token] })
await h.done()
