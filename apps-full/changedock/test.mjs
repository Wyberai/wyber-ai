import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let clock = new Date('2027-03-01T10:00:00Z')
const h = await harness(build, { now: () => new Date(clock) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
const rel = (title, kind, extra) => ok('/api/releases', 'POST', { title, entries: [{ kind, body: title }], ...extra })
const log = async () => (await ok('/api/public/changelog', 'GET', null, out)).releases

await test('versions follow the kind of change', async () => {
  assert.equal((await ok('/api/next-version?kind=new')).version, '0.1.0')
  assert.equal((await rel('a', 'new')).version, '0.1.0')
  assert.equal((await rel('b', 'fixed')).version, '0.1.1')
  assert.equal((await rel('c', 'breaking')).version, '1.0.0')
  await refused(409, '/api/releases', 'POST', { title: 'x', version: '1.0.0', entries: [{ kind: 'new', body: 'x' }] })
  await refused(400, '/api/releases', 'POST', { title: 'x', version: 'two', entries: [{ kind: 'new', body: 'x' }] })
})
await test('drafts are private; scheduled ones go out on time', async () => {
  const id = (await ok('/api/releases')).find((r) => r.title === 'a').id
  await refused(400, `/api/releases/${id}/publish`, 'POST', { at: '2027-01-01T00:00:00Z' })
  await ok(`/api/releases/${id}/publish`, 'POST', { at: '2027-03-02T00:00:00Z' })
  assert.equal((await log()).length, 0)
  clock = new Date('2027-03-02T00:01:00Z')
  assert.equal((await log()).length, 1)
  await refused(409, '/api/releases/' + id, 'DELETE')
})
await test('only confirmed subscribers are mailed', async () => {
  await ok('/api/public/subscribe', 'POST', { email: 'yes@example.test' }, out)
  await ok('/api/public/subscribe', 'POST', { email: 'no@example.test' }, out)
  const mail = await ok('/api/outbox')
  const token = mail.find((m) => (m.to ?? m.recipient ?? JSON.stringify(m)).includes('yes@')).body.split('=').pop()
  await ok('/api/public/confirm/' + token, 'POST', {}, out)
  const id = (await ok('/api/releases')).find((r) => r.title === 'b').id
  await ok(`/api/releases/${id}/publish`, 'POST', {})
  const sent = (await ok('/api/outbox')).filter((m) => JSON.stringify(m).includes('0.1.1'))
  assert.equal(sent.length, 1)
})
await test('one reaction per reader', async () => {
  const id = (await log())[0].id
  await ok('/api/public/react/' + id, 'POST', { mood: 'ok' }, out)
  assert.deepEqual(await ok('/api/public/react/' + id, 'POST', { mood: 'love' }, out), { love: 1 })
})
await test('staff write, the owner publishes', async () => {
  const as = { cookie: await h.staff() }
  const r = await ok('/api/releases', 'POST', { title: 'd', entries: [{ kind: 'new', body: 'd' }] }, as)
  await refused(403, `/api/releases/${r.id}/publish`, 'POST', {}, as)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('list_releases', {})).isError) })
await h.screens([['Subscribers', 'yes@example.test'], ['Settings', 'Webhooks'], ['Releases', 'Public changelog']], { publicPages: ['/?changelog'] })
await h.done()
