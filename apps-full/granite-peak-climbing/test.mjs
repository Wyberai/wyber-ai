import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, age } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T12:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, adult, kid
const out = { cookie: '' }
const sign = async (name, born, extra) => (await ok('/api/public/climbers', 'POST', { name, born, email: `${name}@example.test`, agree: true, ...extra }, out)).token
const see = (t) => ok('/api/public/climber/' + t, 'GET', null, out)
const book = (t, s) => ok('/api/public/climber/' + t, 'POST', { what: 'book', course: s.course, date: s.date }, out)
const no = (t, s) => refused(409, '/api/public/climber/' + t, 'POST', { what: 'book', course: s.course, date: s.date }, out)
const desk = () => ok('/api/desk')
const id_ = async (name) => (await desk()).climbers.find((c) => c.name === name).id
const act = async (name, b, cookie) => ok(`/api/climbers/${await id_(name)}`, 'POST', b, cookie ? { cookie } : {})
const stop = async (name, b) => refused(409, `/api/climbers/${await id_(name)}`, 'POST', b)

await test('under 18s need a guardian', async () => {
  assert.deepEqual([age('2009-03-10', '2027-03-10'), age('2009-03-11', '2027-03-10')], [18, 17])
  await refused(400, '/api/public/climbers', 'POST', { name: 'k', born: '2016-01-01', email: 'k@example.test', agree: true }, out)
  await refused(400, '/api/public/climbers', 'POST', { name: 'a', born: '1990-01-01', email: 'a@example.test' }, out)
  adult = await sign('ana', '1990-01-01')
  kid = await sign('kit', '2017-01-01', { guardian: 'G' })
})
await test('ages, places and the belay rule', async () => {
  const list = (await see(adult)).sessions
  const find = (n) => list.find((s) => s.name === n)
  await no(adult, find('Kids club'))
  await no(kid, find('Belay course'))
  await no(adult, find('Lead course'))
  await book(kid, find('Kids club'))
  await no(kid, find('Kids club'))
  for (let i = 0; i < 4; i++) { const t = await sign('l' + i, '1990-01-01'); await act('l' + i, { what: 'belay' }); await book(t, find('Lead course')) }
  await act('ana', { what: 'belay' })
  await no(adult, find('Lead course'))
})
await test('entry at the desk', async () => {
  sam = await h.staff()
  await stop('kit', { what: 'belay' })
  await stop('kit', { what: 'admit', how: 'day' })
  await stop('ana', { what: 'admit', how: 'pass' })
  await act('ana', { what: 'pass' }, sam)
  await act('ana', { what: 'admit', how: 'pass' }, sam)
  await act('ana', { what: 'pass' }, sam)
  assert.equal((await see(adult)).passuntil, '2027-05-09')
  time = new Date('2027-03-13T10:00:00')
  const r = (await desk()).register[0]
  assert.equal(r.guardian, 'G')
  await ok(`/api/places/${r.id}/came`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/places/${r.id}/came`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('session_places', {})).content[0].text; assert.ok(t.includes('Taster hour') && !t.includes('@')) })
await h.screens([['Climbers', 'ana'], ['Admin', 'API keys'], ['Register', 'kit']], { start: '/?admin', publicPages: ['/?me=' + adult] })
await h.done()
