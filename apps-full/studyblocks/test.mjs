import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T16:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, T, sam
const study = (cookie) => ok('/api/study', 'GET', null, cookie ? { cookie } : {})
const topics = async () => (await study()).subjects[0].topics

await test('topics pasted as a list, once each', async () => {
  await refused(400, '/api/subjects', 'POST', { name: 'Past', exam: '2027-01-01' })
  await ok('/api/subjects', 'POST', { name: 'Biology', exam: '2027-03-22' })
  S = (await study()).subjects[0].id
  assert.equal((await ok(`/api/subjects/${S}/topics`, 'POST', { names: 'Cells\n\nEnzymes\nCells\nGenes' })).added, 3)
  const d = await study()
  assert.deepEqual([d.plan.map((t) => t.why), d.risk[0].topics.length], [['new'], 3])
  T = d.subjects[0].topics[0].id
})
await test('spacing grows with confidence and stops before the exam', async () => {
  await refused(400, `/api/topics/${T}/review`, 'POST', { confidence: 9 })
  await ok(`/api/topics/${T}/review`, 'POST', { confidence: 2, minutes: 20 })
  assert.equal((await topics())[0].due, '2027-03-13')
  time = new Date('2027-03-13T16:00:00')
  assert.equal((await study()).plan[0].why, 'review')
  await ok(`/api/topics/${T}/review`, 'POST', { confidence: 5 })
  const t = (await topics())[0]
  assert.deepEqual([t.due, t.stage, (await study()).subjects[0].ready], ['2027-03-21', 'mastered', 33])
  assert.equal((await study()).week.at(-1).value, 25)
})
await test('one pupil cannot touch another’s work', async () => {
  sam = await h.staff()
  assert.equal((await study(sam)).subjects.length, 0)
  await refused(404, `/api/topics/${T}/review`, 'POST', { confidence: 1 }, { cookie: sam })
  await refused(404, `/api/subjects/${S}`, 'DELETE', null, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('at_risk', {})).content[0].text.includes('Enzymes')) })
await h.screens([['Subjects', 'Add a subject'], ['Week', 'Minutes each day'], ['Me⚙', 'home screen'], ['Today', 'Biology']])
await h.done()
