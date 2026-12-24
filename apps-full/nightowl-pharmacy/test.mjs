import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T22:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let p, rid, link
const born = '1970-01-02'
const counter = () => ok('/api/counter')
const me = (body = {}, status, b = born) => (status ? refused(status, '/api/public/me/' + link, 'POST', { born: b, ...body }, out) : ok('/api/public/me/' + link, 'POST', { born: b, ...body }, out))
const step = (qid, what, body = {}, status) => (status ? refused(status, `/api/requests/${qid}/${what}`, 'POST', body) : ok(`/api/requests/${qid}/${what}`, 'POST', body))

await test('medicines are shown only with the date of birth', async () => {
  await ok('/api/patients', 'POST', { name: 'Pat', born, email: 'pat@example.test', allergies: 'none' })
  ;({ id: p, link } = (await ok('/api/patients'))[0])
  await ok(`/api/patients/${p}/repeats`, 'POST', { medicine: 'Med', directions: 'd', days: 28, left: 2, review_by: '2027-12-01' })
  await me({}, 403, '1970-01-03')
  rid = (await me()).repeats[0].id
})
await test('nothing is prepared without a pharmacist decision', async () => {
  await me({ action: 'ask', repeats: [rid] })
  await me({ action: 'ask', repeats: [rid] }, 409)
  const q = (await counter()).queue[0]
  await step(q.id, 'ready', {}, 409)
  await step(q.id, 'decide', { decision: 'refuse' }, 400)
  await step(q.id, 'decide', { decision: 'approve' })
  await step(q.id, 'ready')
  await step(q.id, 'collect', { born: '1999-01-01' }, 409)
  await step(q.id, 'collect', { born })
  assert.equal((await me()).repeats[0].left, 1)
})
await test('early repeats need a written reason', async () => {
  await me({ action: 'ask', repeats: [rid] })
  const q = (await counter()).queue.find((x) => x.state === 'asked')
  assert.equal(q.early, 1)
  await step(q.id, 'decide', { decision: 'approve' }, 400)
  await step(q.id, 'decide', { decision: 'approve', note: 'holiday' })
})
await test('counts run out, reviews expire, stopping cancels', async () => {
  const q = (await counter()).queue.find((x) => x.state === 'approved')
  await step(q.id, 'ready'); await step(q.id, 'collect', { born })
  assert.ok((await me()).repeats[0].blocked.includes('no repeats'))
  await ok(`/api/patients/${p}/repeats`, 'POST', { medicine: 'Other', directions: 'd', days: 28, left: 3, review_by: '2027-02-01' })
  assert.ok((await me()).repeats.find((r) => r.medicine === 'Other').blocked.includes('review'))
  await ok(`/api/repeats/${rid}/stop`, 'POST', {})
  assert.ok(!(await me()).repeats.some((r) => r.medicine === 'Med'))
})
await test('MCP gives counts, never patients', async () => { const mcp = await h.mcp(); const t = (await mcp('queue_counts', {})).content[0].text; assert.ok(!t.includes('Pat') && !t.includes('Med')) })
await h.screens([['Patients', 'Register'], ['Settings', 'Webhooks'], ['Counter', 'Counter']], { publicPages: ['/?home', '/?me=' + link] })
await h.done()
