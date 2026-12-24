import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const png = 'data:image/png;base64,iVBORw0KGgo='
let iid, n
const answer = (position, outcome, note) => ok(`/api/inspections/${iid}/answer`, 'POST', { position, outcome, note })
const move = (action, note, opts) => ok(`/api/defects/${n}/move`, 'POST', { action, note }, opts)

await test('every check answered, fails explained', async () => {
  iid = (await ok('/api/inspections', 'POST', { templateId: 't1', area: 'Flat 1', date: '2027-03-01' })).id
  await refused(409, `/api/inspections/${iid}/signoff`, 'POST', {})
  await refused(400, `/api/inspections/${iid}/answer`, 'POST', { position: 0, outcome: 'fail' })
  await answer(0, 'fail', 'Loose'); for (const p of [1, 2]) await answer(p, 'pass'); await answer(3, 'na')
  await refused(409, `/api/inspections/${iid}/signoff`, 'POST', {})
})
await test('defects: due by priority, fixed by one and closed by the manager', async () => {
  n = (await ok(`/api/inspections/${iid}/defects`, 'POST', { what: 'Loose cable', trade: 'Electric', priority: 'high' })).number
  assert.equal((await ok('/api/defects'))[0].due, '2027-03-08')
  await refused(400, `/api/defects/${n}/photo`, 'POST', { data: 'data:text/html;base64,AAAA' })
  await ok(`/api/defects/${n}/photo`, 'POST', { data: png }, as)
  await move('fixed', 'Clipped', as)
  await ok(`/api/defects/${n}/photo`, 'POST', { data: png }, as)
  assert.deepEqual((await ok('/api/defects/' + n)).photos.map((p) => p.stage), ['before', 'after'])
  await refused(403, `/api/defects/${n}/move`, 'POST', { action: 'close' }, as)
  await refused(409, `/api/inspections/${iid}/signoff`, 'POST', {})
  await move('close')
})
await test('sign-off locks the record', async () => {
  await ok(`/api/inspections/${iid}/signoff`, 'POST', {})
  await refused(409, `/api/inspections/${iid}/answer`, 'POST', { position: 1, outcome: 'fail', note: 'x' })
  await refused(409, `/api/inspections/${iid}/defects`, 'POST', { what: 'x', trade: 'y', priority: 'high' })
  await refused(409, `/api/defects/${n}/move`, 'POST', { action: 'reopen' })
})
await test('the diary only grows', async () => {
  const e = { weather: 'Dry', workers: 3, note: 'Poured slab' }
  await ok('/api/diary', 'POST', e, as)
  await refused(400, '/api/diary', 'POST', { ...e, date: '2027-03-02' })
  await refused(404, '/api/diary/x', 'DELETE')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('inspections', {})).isError) })
await h.screens([['Defects', 'Loose cable'], ['Site diary', 'Poured slab'], ['Checklists', 'Roof handover'], ['Settings', 'Webhooks'], ['Inspections', 'Flat 1']])
await h.done()
