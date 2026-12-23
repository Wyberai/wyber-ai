import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let c, tokens, print
const get = () => ok('/api/contracts/' + c)
const post = (what, body, o) => ok(`/api/contracts/${c}/${what}`, 'POST', body ?? {}, o)
const no = (status, what, body, o) => refused(status, `/api/contracts/${c}/${what}`, 'POST', body ?? {}, o)
const signers = [{ name: 'A', email: 'a@example.test' }, { name: 'B', email: 'b@example.test' }]
const sign = (i, body) => ok('/api/public/sign/' + tokens[i], 'POST', body, out)

await test('writers cannot approve their own wording; edits reset approval', async () => {
  c = (await ok('/api/contracts', 'POST', { title: 'T', party: 'P', body: 'One', ends: '2027-06-01', notice: 60 }, as)).id
  await no(409, 'send', { signers })
  await post('submit', {}, as)
  await no(403, 'approve', {}, as)
  await post('approve')
  await post('revise', { body: 'Two' }, as)
  assert.equal((await get()).approved, false)
  await no(409, 'send', { signers })
  await post('submit'); await post('approve')
})
await test('sent wording is frozen and signatures are tied to it', async () => {
  await post('send', { signers })
  await no(409, 'revise', { body: 'Three' })
  tokens = (await get()).people.map((p) => p.token)
  print = (await ok('/api/public/sign/' + tokens[0], 'GET', null, out)).fingerprint
  assert.equal(print.length, 64)
  await refused(409, '/api/public/sign/' + tokens[0], 'POST', { signature: 'A', agree: true, fingerprint: 'x' }, out)
  await refused(400, '/api/public/sign/' + tokens[0], 'POST', { signature: 'A', fingerprint: print }, out)
})
await test('active only when everyone has signed', async () => {
  await sign(0, { signature: 'A', agree: true, fingerprint: print })
  await refused(409, '/api/public/sign/' + tokens[0], 'POST', { signature: 'A', agree: true, fingerprint: print }, out)
  assert.equal((await get()).stage, 'out to sign')
  await sign(1, { signature: 'B', agree: true, fingerprint: print })
  assert.equal((await get()).stage, 'active')
  await no(409, 'recall')
})
await test('the notice date is watched', async () => {
  assert.deepEqual((await get()).watch, { noticeBy: '2027-04-02', state: 'fine' })
  time = new Date('2027-03-20T09:00:00'); assert.equal((await get()).watch.state, 'soon')
  time = new Date('2027-04-10T09:00:00'); assert.equal((await get()).watch.state, 'act now')
})
await test('declining returns it to drafting', async () => {
  c = (await ok('/api/contracts', 'POST', { title: 'U', party: 'Q', body: 'x' })).id
  await post('submit'); await post('approve'); await post('send', { signers: [signers[0]] })
  const t = (await get()).people[0].token
  const p = (await ok('/api/public/sign/' + t, 'GET', null, out)).fingerprint
  await ok('/api/public/sign/' + t, 'POST', { decline: 'No', fingerprint: p }, out)
  assert.equal((await get()).stage, 'drafting')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('contracts', {})).content[0].text.includes(tokens[0])) })
await h.screens([['Settings', 'Webhooks'], ['Contracts', 'Dates to act on']], { publicPages: ['/?sign=' + tokens[0]] })
await h.done()
