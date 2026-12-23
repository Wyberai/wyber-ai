import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, runoff } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T12:00:00') })
const { test, ok, refused } = h
await h.owner()
let R, ids, tokens
const out = { cookie: '' }
const room = async () => (await ok('/api/rooms')).rooms.find((r) => r.id === R)
const vote = (t, ranking) => ok('/api/public/ballot/' + t, 'POST', { ranking }, out)

await test('instant run-off moves second choices on', async () => {
  const r = runoff(['a', 'b', 'c'], [['a'], ['a'], ['b'], ['b'], ['c', 'b']])
  assert.deepEqual([r.winner, r.rounds.length, r.rounds[1].b], ['b', 2, 3])
  assert.equal(runoff(['a', 'b'], []).winner, null)
})
await test('a room, its voters and their ideas', async () => {
  await refused(400, '/api/rooms', 'POST', { question: 'q', voters: 'Solo' })
  await refused(400, '/api/rooms', 'POST', { question: 'q', voters: 'Ana, ana' })
  R = (await ok('/api/rooms', 'POST', { question: 'Dinner?', voters: 'Ana\nRaj\nMia\nLee\nSol' })).id
  tokens = (await room()).voters.map((v) => v.token)
  await ok(`/api/public/ballot/${tokens[0]}/suggest`, 'POST', { label: 'Noodles' }, out)
  await refused(409, `/api/public/ballot/${tokens[1]}/suggest`, 'POST', { label: 'noodles' }, out)
  for (const label of ['Pub', 'Pizza']) await ok(`/api/rooms/${R}/options`, 'POST', { label })
  await refused(409, '/api/public/ballot/' + tokens[0], 'POST', { ranking: ['x'] }, out)
  ids = (await room()).options.map((o) => o.id)
})
await test('shortlist, ranked ballots, result', async () => {
  await refused(400, `/api/rooms/${R}/open`, 'POST', { options: [ids[0]] })
  await ok(`/api/rooms/${R}/open`, 'POST', { options: ids })
  await refused(409, `/api/rooms/${R}/close`, 'POST', {})
  await refused(400, '/api/public/ballot/' + tokens[0], 'POST', { ranking: ['nope'] }, out)
  const [a, b, c] = ids
  const [t1, t2, t3, t4, t5] = tokens
  for (const [t, r] of [[t1, [a]], [t2, [a]], [t3, [b]], [t4, [b]], [t5, [c, b]]]) await vote(t, r)
  const mine = await ok('/api/public/ballot/' + t1, 'GET', null, out)
  assert.deepEqual([mine.ranking, mine.cast, JSON.stringify(mine).includes('"by_"')], [[a], 5, false])
  await ok(`/api/rooms/${R}/close`, 'POST', {})
  const d = await room()
  assert.deepEqual([d.winner, d.stage, d.rounds.length], [b, 'chosen', 2])
  await refused(409, '/api/public/ballot/' + t1, 'POST', { ranking: [a] }, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('decisions', {})).content[0].text.includes('Pub')) })
await h.screens([['Ask', 'Ask the group'], ['Me⚙', 'home screen'], ['Rooms', 'Dinner?']], { publicPages: ['/?ballot=' + tokens[0]] })
await h.done()
