import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, SKILLS } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, other, P
const out = { cookie: '' }
const join = async (name) => (await ok('/api/public/pupils', 'POST', { name, gear: 'Manual', email: `${name}@example.test`, phone: '1', licence: 'ABCDE12345' }, out)).token
const act = (t, b) => ok('/api/public/pupil/' + t, 'POST', b, out)
const see = (t = token) => ok('/api/public/pupil/' + t, 'GET', null, out)
const diary = () => ok('/api/diary')
const book = (t, date, hour) => act(t, { what: 'book', date, hour })

await test('a block is used up as you book', async () => {
  token = await join('ana')
  other = await join('bo')
  sam = await h.staff()
  P = (await diary()).pupils[0].id
  await ok(`/api/pupils/${P}`, 'POST', { what: 'block' }, { cookie: sam })
  assert.equal((await book(token, '2027-03-12', 9)).credit, 9)
  await refused(409, '/api/public/pupil/' + other, 'POST', { what: 'book', date: '2027-03-12', hour: 9 }, out)
  await refused(409, '/api/public/pupil/' + token, 'POST', { what: 'book', date: '2027-03-12', hour: 14 }, out)
  await refused(409, '/api/public/pupil/' + token, 'POST', { what: 'book', date: '2027-03-14', hour: 9 }, out)
})
await test('48 hours notice keeps the lesson', async () => {
  await book(token, '2027-03-20', 10)
  const l = (await see()).lessons.find((x) => x.date === '2027-03-20')
  assert.equal((await act(token, { what: 'cancel', lesson: l.id })).credit, 9)
  const soon = (await book(token, '2027-03-11', 16)).lessons.find((x) => x.date === '2027-03-11')
  assert.equal((await act(token, { what: 'cancel', lesson: soon.id })).credit, 8)
})
await test('notes, skills and the test date', async () => {
  const l = (await diary()).lessons[0]
  await refused(409, `/api/lessons/${l.id}`, 'POST', { practise: 'p' })
  await refused(409, `/api/pupils/${P}`, 'POST', { what: 'test', date: '2027-05-01' })
  time = new Date('2027-03-12T10:00:00')
  await ok(`/api/lessons/${l.id}`, 'POST', { practise: 'Mirrors first', skills: Object.fromEntries(SKILLS.map((s) => [s, 3])) }, { cookie: sam })
  const v = await see()
  assert.deepEqual([v.ready, v.licence], [true, undefined])
  assert.ok(v.lessons.some((x) => x.practise === 'Mirrors first'))
  await ok(`/api/pupils/${P}`, 'POST', { what: 'test', date: '2027-05-01' }, { cookie: sam })
  await book(token, '2027-03-19', 9)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_hours', { gear: 'Manual' })).content[0].text; assert.ok(t.includes('2027-03-13') && !t.includes('@')) })
await h.screens([['Pupils', 'ana'], ['Admin', 'API keys'], ['Diary', 'ana']], { start: '/?admin', publicPages: ['/?pupil=' + token] })
await h.done()
