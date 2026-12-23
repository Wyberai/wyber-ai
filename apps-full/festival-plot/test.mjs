import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, clashes } from './app.mjs'

let time = new Date('2027-03-12T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B
const out = { cookie: '' }
const act = (name, stage, from, to) => ok('/api/acts', 'POST', { name, stage, date: '2027-03-12', from, to })
const pick = async (token, name, what) => { const id = (await ok('/api/lineup')).acts.find((a) => a.name === name).id; return ok('/api/public/friend/' + token, 'POST', { act: id, what }, out) }

await test('walking time counts between stages', async () => {
  const set = (id, stage, starts, ends) => ({ id, stage, starts, ends })
  assert.equal(clashes(set(1, 'a', 0, 60), set(2, 'a', 60, 120), 10), false)
  assert.equal(clashes(set(1, 'a', 0, 60), set(2, 'b', 65, 120), 10), true)
})
await test('set times, past midnight too', async () => {
  await act('One', 'Meadow', '18:00', '19:00')
  await act('Two', 'Barn', '19:05', '20:00')
  await act('Late', 'Barn', '00:30', '01:30')
  await refused(409, '/api/acts', 'POST', { name: 'x', stage: 'Meadow', date: '2027-03-12', from: '18:30', to: '19:30' })
  const d = await ok('/api/lineup')
  assert.deepEqual(d.acts.map((a) => [a.name, a.day]), [['One', '2027-03-12'], ['Two', '2027-03-12'], ['Late', '2027-03-12']])
})
await test('clashes and friends', async () => {
  A = (await ok('/api/public/join', 'POST', { name: 'Ann' }, out)).token
  B = (await ok('/api/public/join', 'POST', { name: 'Bo' }, out)).token
  await pick(A, 'One', 'must')
  let v = await pick(A, 'Two', 'want')
  assert.deepEqual([v.acts[0].status, v.acts[0].clash, v.acts[2].status], ['clash', ['Two'], ''])
  v = await pick(B, 'One', 'want')
  assert.deepEqual(v.acts[0].friends, ['Ann'])
  v = await pick(A, 'Two', 'drop')
  assert.equal(v.acts[0].status, 'want')
  await refused(409, '/api/public/friend/' + A, 'POST', { act: v.acts[0].id, what: 'seen' }, out)
  time = new Date('2027-03-12T18:30:00')
  assert.equal((await pick(A, 'One', 'seen')).acts[0].status, 'seen')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('group_favourites', {})).content[0].text.includes('One')) })
await h.screens([['Add', 'Add a set'], ['Group', 'friends'], ['Me⚙', 'home screen'], ['Line-up', 'Meadow']], { publicPages: ['/?join', '/?f=' + A] })
await h.done()
