import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T18:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let D, S
const kennel = () => ok('/api/kennel')
const skill = async () => (await kennel()).dogs[0].skills.find((s) => s.id === S)
const go = (wins) => ok(`/api/skills/${S}/session`, 'POST', { wins })

await test('ready-made and own skills', async () => {
  await ok('/api/dogs', 'POST', { name: 'Biscuit' })
  D = (await kennel()).dogs[0].id
  await refused(400, `/api/dogs/${D}/skills`, 'POST', { name: 'Spin' })
  await ok(`/api/dogs/${D}/skills`, 'POST', { name: 'Spin', steps: 'Follow the hand\nSpin on the word' })
  await refused(409, `/api/dogs/${D}/skills`, 'POST', { name: 'Spin', steps: 'x' })
  await ok(`/api/dogs/${D}/skills`, 'POST', { name: 'Sit' })
  const d = await kennel()
  S = d.dogs[0].skills[0].id
  assert.equal(d.dogs[0].skills[1].steps.length, 4)
})
await test('two good sessions move on, two hard ones go back', async () => {
  await refused(400, `/api/skills/${S}/session`, 'POST', { wins: 11 })
  assert.equal((await go(9)).moved, '')
  assert.equal((await go(8)).moved, 'up')
  assert.equal((await go(2)).moved, '')
  assert.equal((await go(3)).moved, 'back')
  assert.equal((await skill()).step, 0)
  await go(9); await go(9); await go(9)
  assert.equal((await go(10)).moved, 'solid')
  assert.deepEqual([(await skill()).stage, (await skill()).step], ['solid', 1])
})
await test('streak of days', async () => {
  time = new Date('2027-03-11T18:00:00')
  assert.equal((await kennel()).streak, 1)
  await go(8)
  assert.equal((await kennel()).streak, 2)
  time = new Date('2027-03-14T18:00:00')
  assert.equal((await kennel()).streak, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('training_progress', {})).content[0].text.includes('Spin')) })
await h.screens([['Dogs', 'Add a dog'], ['Me⚙', 'home screen'], ['Train', 'Spin']])
await h.done()
