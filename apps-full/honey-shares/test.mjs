import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

process.env.SAMPLE = 'off'
const h = await harness(build, { now: () => new Date('2027-07-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let H, token, other
const post = (path, body, status) => (status ? refused(status, path, 'POST', body, out) : ok(path, 'POST', body, out))
const adopt = (email, shares, status) => post('/api/public/adopt', { hive: H, shares, name: 'N', email }, status)
const apiary = async () => (await ok('/api/apiary')).hives[0]
const view = () => ok('/api/public/share/' + token, 'GET', null, out)

await test('shares are limited', async () => {
  await ok('/api/hives', 'POST', { name: 'Clover', apiary: 'a', season: 2027, shares: 5, price: 4000 })
  H = (await ok('/api/public/hives', 'GET', null, out)).hives[0].id
  token = (await adopt('a@example.test', 2)).token
  other = (await adopt('b@example.test', 2)).token
  await adopt('a@example.test', 1, 409)
  await adopt('c@example.test', 2, 409)
})
await test('private visits stay private', async () => {
  await ok(`/api/hives/${H}/note`, 'POST', { kind: 'visit', note: 'mites', private: true })
  await ok(`/api/hives/${H}/note`, 'POST', { kind: 'visit', note: 'all well' })
  assert.deepEqual((await view()).diary.map((n) => n.note), ['all well'])
})
await test('harvest split after the keeper’s part, paid members only', async () => {
  await refused(409, `/api/hives/${H}/allocate`, 'POST', {})
  await ok(`/api/hives/${H}/note`, 'POST', { kind: 'harvest', note: 'h', grams: 10200 })
  await refused(409, `/api/hives/${H}/allocate`, 'POST', {})
  const [a, b] = (await apiary()).members
  await ok(`/api/members/${a.id}/paid`, 'POST', {})
  await ok(`/api/members/${b.id}/remove`, 'POST', {})
  const r = await ok(`/api/hives/${H}/allocate`, 'POST', {})
  assert.deepEqual([r.keeper, r.per, r.spare], [6, 4, 16])
  assert.equal((await view()).jars, 8)
  assert.equal((await ok('/api/public/share/' + other, 'GET', null, out)).jars, 0)
})
await test('collection cannot exceed the allocation', async () => {
  const [a] = (await apiary()).members
  await refused(409, `/api/members/${a.id}/collected`, 'POST', { jars: 9 })
  await ok(`/api/members/${a.id}/collected`, 'POST', { jars: 8 })
  await refused(409, `/api/hives/${H}/note`, 'POST', { kind: 'harvest', note: 'x', grams: 1 })
  await adopt('d@example.test', 1, 409)
})
await test('MCP', async () => { await ok('/api/hives', 'POST', { name: 'Heather', apiary: 'moor', season: 2027, shares: 6, price: 5000 }); const mcp = await h.mcp(); assert.ok((await mcp('hives', {})).content[0].text.includes('Heather')) })
await h.screens([['New hive', 'Price a share'], ['Settings', 'Webhooks'], ['Apiary', 'Jars a share']], { publicPages: ['/?hives', '/?share=' + token] })
await h.done()
