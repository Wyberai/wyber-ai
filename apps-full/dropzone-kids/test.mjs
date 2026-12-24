import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T17:00:00') })
const { test, ok, refused } = h
await h.owner()
let C, D, P, Q, token, sam
const out = { cookie: '' }
const club = () => ok('/api/club')
const of = async (cid) => (await club()).children.find((c) => c.id === cid)

await test('children and their collectors', async () => {
  C = (await ok('/api/children', 'POST', { name: 'Rosa', word: 'Marigold' })).id
  D = (await ok('/api/children', 'POST', { name: 'Ben', word: 'Kestrel' })).id
  await ok(`/api/children/${C}/people`, 'POST', { name: 'Ana', relation: 'Mum' })
  await ok(`/api/children/${D}/people`, 'POST', { name: 'Raj', relation: 'Dad' })
  P = (await of(C)).people[0].id; Q = (await of(D)).people[0].id; token = (await of(C)).token
})
await test('only the named person with the word', async () => {
  sam = await h.staff()
  const s = { cookie: sam }
  await refused(409, `/api/children/${C}/collect`, 'POST', { person: P, word: 'marigold' }, s)
  await ok(`/api/children/${C}/in`, 'POST', {}, s)
  await refused(403, `/api/children/${C}/collect`, 'POST', { person: Q, word: 'marigold' }, s)
  await refused(403, `/api/children/${C}/collect`, 'POST', { person: P, word: 'kestrel' }, s)
  await ok(`/api/children/${C}/collect`, 'POST', { person: P, word: ' MARIGOLD ' }, s)
  assert.deepEqual([(await of(C)).stage, (await of(C)).by, (await of(C)).staff], ['collected', 'Ana', 'Sam Staff'])
})
await test('five wrong words lock it, the manager releases with a reason', async () => {
  await ok(`/api/children/${D}/in`, 'POST', {})
  for (let i = 0; i < 5; i++) await refused(403, `/api/children/${D}/collect`, 'POST', { person: Q, word: 'no' }, { cookie: sam })
  await refused(429, `/api/children/${D}/collect`, 'POST', { person: Q, word: 'kestrel' }, { cookie: sam })
  await refused(403, `/api/children/${D}/release`, 'POST', { person: Q, why: 'x' }, { cookie: sam })
  await refused(400, `/api/children/${D}/release`, 'POST', { person: Q })
  assert.equal((await of(D)).stage, 'in club')
  await ok(`/api/children/${D}/release`, 'POST', { person: Q, why: 'Phoned the office' })
  assert.equal((await of(D)).stage, 'collected')
})
await test('families see status but never the word', async () => {
  const v = await ok('/api/public/family/' + token, 'GET', null, out)
  assert.deepEqual([v.stage, v.by, JSON.stringify(v).toLowerCase().includes('marigold')], ['collected', 'Ana', false])
  assert.equal(JSON.stringify(await club()).includes('Marigold'), false)
  await refused(409, `/api/public/family/${token}/coming`, 'POST', { minutes: 5 }, out)
})
await test('MCP', async () => { const E = (await ok('/api/children', 'POST', { name: 'Zed', word: 'otter' })).id; await ok(`/api/children/${E}/in`, 'POST', {}); const mcp = await h.mcp(); assert.ok((await mcp('who_is_in', {})).content[0].text.includes('Zed')) })
await h.screens([['Children', 'Add a child'], ['Me⚙', 'home screen'], ['Door', 'Zed']], { publicPages: ['/?family=' + token] })
await h.done()
