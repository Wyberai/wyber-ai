import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
const sub = { title: 'Book', author: 'Ann Writer', email: 'ann@example.test', words: 50000, synopsis: 's', link: 'https://example.test/a' }
let mid

await test('submissions: links checked, one at a time, can be closed', async () => {
  await refused(400, '/api/public/submit', 'POST', { ...sub, link: 'javascript:1' }, out)
  await ok('/api/public/submit', 'POST', sub, out)
  await refused(409, '/api/public/submit', 'POST', sub, out)
  mid = (await ok('/api/manuscripts'))[0].id
})
await test('readers do not see the author or others first', async () => {
  await ok(`/api/manuscripts/${mid}/read`, 'POST', { score: 2, report: 'Owner view' })
  const v = await ok('/api/manuscripts/' + mid, 'GET', null, as)
  assert.equal(v.author, 'Withheld until a decision'); assert.equal(v.reads.length, 0); assert.ok(!('email' in v) && !('token' in v))
  await ok(`/api/manuscripts/${mid}/read`, 'POST', { score: 4, report: 'Good' }, as)
  assert.equal((await ok('/api/manuscripts/' + mid, 'GET', null, as)).average, 3)
})
await test('accepting schedules back from publication', async () => {
  await refused(403, `/api/manuscripts/${mid}/decide`, 'POST', { accept: true, publish: '2027-12-01', letter: 'y' }, as)
  await refused(400, `/api/manuscripts/${mid}/decide`, 'POST', { accept: true, publish: '2027-04-01', letter: 'y' })
  await ok(`/api/manuscripts/${mid}/decide`, 'POST', { accept: true, publish: '2027-12-01', letter: 'Yes please' })
  const v = await ok('/api/manuscripts/' + mid)
  assert.equal(v.steps[6].due, '2027-10-27'); assert.equal(v.author, 'Ann Writer')
})
await test('steps in order; moving the date moves what is left', async () => {
  await refused(409, `/api/manuscripts/${mid}/step`, 'POST', { position: 2 })
  await ok(`/api/manuscripts/${mid}/step`, 'POST', { position: 0 })
  await ok(`/api/manuscripts/${mid}/publish`, 'POST', { date: '2028-01-05' })
  const v = await ok('/api/manuscripts/' + mid)
  assert.equal(v.steps[0].due, '2027-07-04'); assert.equal(v.steps[6].due, '2027-12-01')
})
let token
await test('the author follows it and sends versions, without the reports', async () => {
  token = (await ok('/api/manuscripts/' + mid)).token
  const a = await ok('/api/public/ms/' + token, 'GET', null, out)
  assert.ok(!('reads' in a) && a.letter === 'Yes please')
  await ok('/api/public/ms/' + token, 'POST', { link: 'https://example.test/b', note: 'Edits in' }, out)
  assert.equal((await ok('/api/manuscripts/' + mid)).versions.length, 2)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('manuscript', { id: mid })).content[0].text.includes(token)) })
await h.screens([['Books', 'Book'], ['Declined', 'None'], ['Settings', 'Webhooks'], ['Reading pile', 'Nothing waiting']], { publicPages: ['/?submit', '/?ms=' + token] })
await h.done()
