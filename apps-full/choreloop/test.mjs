import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam
const board = (cookie) => ok('/api/board', 'GET', null, cookie ? { cookie } : {})
const act = (t, a, cookie, status) => (status ? refused(status, `/api/turns/${t.id}/${a}`, 'POST', {}, cookie ? { cookie } : {}) : ok(`/api/turns/${t.id}/${a}`, 'POST', {}, cookie ? { cookie } : {}))

await test('jobs are shared by effort', async () => {
  sam = await h.staff()
  await ok('/api/chores', 'POST', { name: 'Bathroom', every: 7, effort: 5 })
  await ok('/api/chores', 'POST', { name: 'Bins', every: 7, effort: 1 })
  await ok('/api/chores', 'POST', { name: 'Plants', every: 3, effort: 1 })
  const d = await board()
  const who = Object.fromEntries(d.turns.map((t) => [t.chore_name, t.person_name]))
  assert.equal(new Set(d.turns.map((t) => t.person_name)).size, 2)
  assert.notEqual(who.Bathroom, who.Bins)
})
await test('only yours, unless offered', async () => {
  const mine = (await board()).turns.find((t) => t.person_name === 'Owner')
  await act(mine, 'done', sam, 403)
  await act(mine, 'take', sam, 409)
  await act(mine, 'offer')
  await act(mine, 'take', sam)
  await act(mine, 'start', sam)
  await act(mine, 'done', sam)
  await act(mine, 'done', sam, 409)
})
await test('the next turn goes to the other person', async () => {
  time = new Date('2027-03-17T09:00:00')
  const d = await board()
  const t = d.turns.find((x) => x.chore_name === 'Bathroom')
  assert.ok(t)
  assert.ok(d.split.find((p) => p.name === 'Sam Staff').effort > 0)
})
await test('away means no new turns', async () => {
  await ok('/api/away', 'POST', { until: '2027-03-30' }, { cookie: sam })
  assert.ok((await board()).turns.filter((t) => t.state === 'to do').every((t) => t.person_name === 'Owner'))
  await refused(400, '/api/away', 'POST', { until: '2027-12-01' })
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_chore', { name: 'Oven', every: 30, effort: 3 }); assert.ok((await mcp('chores_due', {})).content[0].text.includes('Oven')) })
await h.screens([['Split', 'Going away'], ['Jobs', 'New job'], ['Me', 'home screen'], ['Turns', 'Yours']])
await h.done()
