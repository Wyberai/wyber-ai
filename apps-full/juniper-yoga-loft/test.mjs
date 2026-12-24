import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday. The yin class that evening is at 19:00.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, first
const out = { cookie: '' }
const add = async (n) => (await ok('/api/public/members', 'POST', { name: n, email: `${n}@example.test` }, out)).token
const act = (t, b) => ok('/api/public/member/' + t, 'POST', b, out)
const see = (t) => ok('/api/public/member/' + t, 'GET', null, out)
const save = (t, c = first) => act(t, { what: 'save', class: c.class, date: c.date })
const studio = () => ok('/api/studio')

await test('one page per email, never handed out', async () => {
  token = await add('ana')
  assert.deepEqual(await ok('/api/public/members', 'POST', { name: 'x', email: 'ana@example.test' }, out), { sent: true })
})
await test('the card pays only for a mat you have', async () => {
  sam = await h.staff()
  await ok(`/api/members/${(await studio()).members[0].id}/card`, 'POST', {}, { cookie: sam })
  first = (await see(token)).classes[0]
  assert.equal(first.date, '2027-03-10')
  assert.equal((await save(token)).credits, 9)
  await refused(409, '/api/public/member/' + token, 'POST', { what: 'save', class: first.class, date: first.date }, out)
})
await test('twelve mats, then the list moves up', async () => {
  const later = (await see(token)).classes[1]
  await save(token, later)
  const rest = []
  for (let i = 0; i < 12; i++) rest.push(await add('m' + i))
  for (let i = 0; i < 11; i++) await save(rest[i], later)
  const w = await save(rest[11], later)
  assert.equal(w.mats[0].state, 'wait')
  const mine = (await see(token)).mats.find((m) => m.date === later.date)
  const after = await act(token, { what: 'cancel', mat: mine.id })
  assert.equal(after.credits, 9)
  assert.equal((await see(rest[11])).mats[0].state, 'in')
})
await test('a late cancel uses the class', async () => {
  const mine = (await see(token)).mats[0]
  assert.equal((await act(token, { what: 'cancel', mat: mine.id })).credits, 9)
})
await test('calling off returns the card class', async () => {
  const c = (await see(token)).classes.find((x) => x.date > '2027-03-12')
  assert.equal((await save(token, c)).credits, 8)
  await ok('/api/offs', 'POST', { class: c.class, date: c.date }, { cookie: sam })
  const v = await see(token)
  assert.equal(v.credits, 9)
  assert.ok(!v.classes.some((x) => x.class === c.class && x.date === c.date))
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_mats', {})).content[0].text; assert.ok(t.includes('Breathwork') && !t.includes('@')) })
await h.screens([['Members', 'ana'], ['Admin', 'API keys'], ['Classes', 'Yin evening']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
