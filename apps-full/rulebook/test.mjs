import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let p, token, other
const get = () => ok('/api/policies/' + p)
const post = (what, body, o) => ok(`/api/policies/${p}/${what}`, 'POST', body ?? {}, o)
const no = (status, what, body, o) => refused(status, `/api/policies/${p}/${what}`, 'POST', body ?? {}, o)
const me = (body, status, t = token) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))

await test('writers cannot approve their own policy', async () => {
  for (const [n, team] of [['Ann', 'Care'], ['Bo', 'Kitchen']]) await ok('/api/team', 'POST', { name: n, team, email: n + '@example.test' })
  ;[{ token }, { token: other }] = (await ok('/api/library')).people
  p = (await ok('/api/policies', 'POST', { title: 'P', team: 'Care', body: 'v1' }, as)).id
  await post('submit', {}, as)
  await no(403, 'publish', { change: 'first' }, as)
  await post('publish', { change: 'first' })
  assert.equal((await get()).total, 1)
})
await test('confirming needs your own name and the live version', async () => {
  await me({ policy: p, version: 1, typed: 'Someone' }, 400)
  await me({ policy: p, version: 1, typed: 'Bo' }, 404, other)
  await me({ policy: p, version: 1, typed: 'ann' })
  assert.equal((await get()).confirmed, 1)
  await no(409, 'remind')
})
await test('a new version needs reading again; the old one stays', async () => {
  await post('revise', { body: 'v2' })
  await post('submit'); await post('publish', { change: 'clearer' })
  const x = await get()
  assert.deepEqual([x.live, x.confirmed, x.versions.length], [2, 0, 2])
  await me({ policy: p, version: 1, typed: 'Ann' }, 409)
  assert.equal((await post('remind')).reminded, 1)
})
await test('review dates come round', async () => {
  time = new Date('2028-03-02T09:00:00')
  assert.equal((await get()).status, 'due review')
  await post('reviewed')
  assert.equal((await get()).review, '2029-03-02')
})
await test('leavers lose their link', async () => {
  const bo = (await ok('/api/library')).people[1]
  await ok(`/api/team/${bo.id}/leave`, 'POST', {})
  await refused(404, '/api/public/me/' + other, 'GET', null, out)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('not_yet_read', {})).content[0].text, /Ann/) })
await h.screens([['People', 'Ann'], ['Settings', 'Webhooks'], ['Policies', 'P']], { publicPages: ['/?me=' + token] })
await h.done()
