import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const base = { type: 'EXT', applicant: 'A Person', email: 'a@example.test', address: '1 Road', proposal: 'Extend' }
let n, token
const at = (d) => { time = new Date(d + 'T09:00:00') }
const get = () => ok('/api/permits/' + n)
const post = (what, body) => ok(`/api/permits/${n}/${what}`, 'POST', body ?? {})
const no = (status, what, body, o) => refused(status, `/api/permits/${n}/${what}`, 'POST', body ?? {}, o)

await test('references are numbered by year', async () => {
  assert.equal((await ok('/api/public/apply', 'POST', base, out)).ref, 'EXT/2027/0001')
  const r = await ok('/api/permits', 'POST', { ...base, type: 'SIGN' })
  assert.equal(r.ref, 'SIGN/2027/0002'); n = 1
})
await test('the clock waits for a complete application', async () => {
  await no(409, 'validate')
  token = (await get()).token
  const view = await ok('/api/public/application/' + token, 'GET', null, out)
  await refused(400, '/api/public/application/' + token, 'POST', { document: view.documents[0].id, link: 'x' }, out)
  for (const d of view.documents) await ok('/api/public/application/' + token, 'POST', { document: d.id, link: 'https://example.test/' + d.id }, out)
  at('2027-03-03'); await post('validate')
  assert.equal((await get()).due, '2027-04-28')
})
await test('asking for information pauses the clock', async () => {
  await post('pause', { question: 'Roof height?' })
  await no(409, 'consult')
  at('2027-03-13'); await post('resume')
  assert.equal((await get()).due, '2027-05-08')
})
await test('consultation must happen and finish before a decision', async () => {
  await no(409, 'decide', { decision: 'granted' })
  await post('consult')
  await ok('/api/public/comment', 'POST', { ref: 'EXT/2027/0001', name: 'Neighbour', stance: 'object', words: 'Too tall' }, out)
  await no(409, 'decide', { decision: 'granted' })
  at('2027-04-10')
  await refused(409, '/api/public/comment', 'POST', { ref: 'EXT/2027/0001', name: 'Late', stance: 'object', words: 'x' }, out)
  await no(400, 'decide', { decision: 'refused' })
  const as = { cookie: await h.staff() }
  await no(403, 'decide', { decision: 'granted' }, as)
  await post('decide', { decision: 'granted', conditions: 'Matching brick' })
})
await test('the public register holds no names', async () => {
  const r = await ok('/api/public/register', 'GET', null, out)
  assert.equal(r.applications.length, 1)
  assert.ok(!JSON.stringify(r.applications).includes('A Person') && !JSON.stringify(r).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('applications', {})).content[0].text.includes(token)) })
await h.screens([['Permit types', 'House extension'], ['Settings', 'Webhooks'], ['Applications', '1 Road']], { publicPages: ['/?register', '/?application=' + token] })
await h.done()
