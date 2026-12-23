import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
const out = { cookie: '' }
let sid, w, token
const get = () => ok('/api/stories/' + sid)
const post = (what, body, o) => ok(`/api/stories/${sid}/${what}`, 'POST', body ?? {}, o)
const no = (status, what, body, o) => refused(status, `/api/stories/${sid}/${what}`, 'POST', body ?? {}, o)

await test('pitch and commission', async () => {
  await ok('/api/writers', 'POST', { name: 'W', email: 'w@example.test' })
  ;[w] = await ok('/api/writers'); token = w.token
  await refused(400, '/api/stories', 'POST', { title: 't', angle: 'a', section: 'Gossip' })
  sid = (await ok('/api/stories', 'POST', { title: 'Story', angle: 'a', section: 'News' })).id
  await no(403, 'commission', { writerId: w.id, words: 100, fee: 5000, due: '2027-03-09' }, as)
  await no(409, 'draft', { body: 'x' })
  await post('commission', { writerId: w.id, words: 100, fee: 5000, due: '2027-03-09' })
})
await test('the writer files; every version is kept', async () => {
  await ok('/api/public/writer/' + token, 'POST', { story: sid, body: 'word '.repeat(120) }, out)
  let s = await get()
  assert.equal(s.stage, 'editing'); assert.equal(s.draftWords, 120); assert.ok(s.over)
  await post('note', { note: 'secret desk note' })
  await post('back', { note: 'Cut twenty' })
  await ok('/api/public/writer/' + token, 'POST', { story: sid, body: 'word '.repeat(100) }, out)
  s = await get()
  assert.deepEqual(s.drafts.map((d) => d.n), [2, 1])
  const desk = await ok('/api/public/writer/' + token, 'GET', null, out)
  assert.ok(!JSON.stringify(desk).includes('secret desk note') && JSON.stringify(desk).includes('Cut twenty'))
})
await test('publishing, then paying once', async () => {
  await refused(409, `/api/writers/${w.id}/pay`, 'POST', {})
  await no(400, 'publish', { url: 'javascript:1' })
  await post('publish', { url: 'https://example.test/s' }, as)
  assert.equal((await get()).publish, '2027-03-01')
  assert.equal((await ok('/api/writers'))[0].owed, 5000)
  await ok(`/api/writers/${w.id}/pay`, 'POST', {})
  await refused(409, `/api/writers/${w.id}/pay`, 'POST', {})
  await no(409, 'schedule', { publish: '2027-04-01' })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('stories', {})).content[0].text.includes(token)) })
await h.screens([['Calendar', 'Mon'], ['Writers', 'Their desk'], ['Settings', 'Webhooks'], ['Board', 'Story']], { publicPages: ['/?writer=' + token] })
await h.done()
