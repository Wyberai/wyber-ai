import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let j, s, p, token
const desk = () => ok('/api/desk')
const post = (what, body) => ok(`/api/pitches/${p}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/pitches/${p}/${what}`, 'POST', body ?? {})
const pitchNew = async (headline, embargo) => { await ok('/api/stories', 'POST', { headline, body: 'b', embargo }); s = (await desk()).stories.find((x) => x.headline === headline).id; await ok('/api/pitches', 'POST', { story: s, journalist: j, angle: 'a' }); p = (await desk()).pitches[0].id }

await test('one story once to each person', async () => {
  await ok('/api/journalists', 'POST', { name: 'J', outlet: 'O', beat: 'B', email: 'j@example.test' })
  ;[{ id: j, token }] = (await desk()).journalists
  await pitchNew('One', '2027-03-10')
  await refused(409, '/api/pitches', 'POST', { story: s, journalist: j, angle: 'a' })
})
await test('one follow up, after three days', async () => {
  await post('send'); await no(409, 'send')
  await no(409, 'chase')
  time = new Date('2027-03-04T09:00:00')
  assert.equal((await desk()).pitches[0].followDue, true)
  await post('chase'); await no(409, 'chase')
})
await test('coverage before an embargo is flagged', async () => {
  await no(400, 'coverage', { title: 't', url: 'javascript:x', date: '2027-03-04', tone: 'positive' })
  await post('coverage', { title: 't', url: 'https://example.test/a', date: '2027-03-04', reach: 500, tone: 'positive' })
  assert.equal((await ok('/api/coverage')).rows[0].broke, true)
  assert.equal((await ok('/api/public/newsroom', 'GET', null, out)).stories.length, 0)
})
await test('weekly cap, and opting out stops everything', async () => {
  await pitchNew('Two'); await post('send')
  await pitchNew('Three'); await post('send').catch(() => {})
  await pitchNew('Four'); await no(409, 'send')
  await ok('/api/public/stop/' + token, 'POST', {}, out)
  time = new Date('2027-04-01T09:00:00')
  await no(409, 'send')
  assert.equal((await desk()).pitches.filter((x) => x.followDue).length, 0)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('coverage_report', {})).content[0].text.includes(token)) })
await h.screens([['Journalists', 'opted out'], ['Coverage', 'broke embargo'], ['Settings', 'Webhooks'], ['Desk', 'Reply rate']], { publicPages: ['/?newsroom', '/?stop=' + token] })
await h.done()
