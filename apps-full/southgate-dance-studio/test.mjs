import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, SPREAD } from './app.mjs'

// A Wednesday; the next Monday is the 15th.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, first
const out = { cookie: '' }
const join = async (n) => (await ok('/api/public/dancers', 'POST', { name: n, email: `${n}@example.test` }, out)).token
const see = (t) => ok('/api/public/dancer/' + t, 'GET', null, out)
const book = (t, role, c = first) => ok('/api/public/dancer/' + t, 'POST', { what: 'book', class: c.class, date: c.date, role }, out)
const no = (t, role, c = first) => refused(409, '/api/public/dancer/' + t, 'POST', { what: 'book', class: c.class, date: c.date, role }, out)

await test('one side cannot run far ahead', async () => {
  assert.equal(SPREAD, 4)
  token = await join('ana')
  first = (await see(token)).classes.find((c) => c.name === 'Ballroom basics')
  await book(token, 'Lead')
  for (let i = 0; i < 3; i++) await book(await join('l' + i), 'Lead')
  const extra = await join('extra')
  await no(extra, 'Lead')
  await book(await join('e'), 'Either')
  await book(extra, 'Lead')
  const f = await join('fo')
  assert.equal((await book(f, 'Follow')).spots[0].paid, 'free')
})
await test('first class free, then the card', async () => {
  sam = await h.staff()
  const me = (await ok('/api/door')).dancers.find((d) => d.name === 'ana')
  await ok(`/api/dancers/${me.id}/pass`, 'POST', {}, { cookie: sam })
  const c = (await see(token)).classes.find((x) => x.name === 'Salsa night')
  const v = await book(token, 'Lead', c)
  assert.deepEqual([v.passes, v.spots.find((s) => s.name === 'Salsa night').paid], [9, 'pass'])
  await no(token, 'Lead', c)
  const back = await ok('/api/public/dancer/' + token, 'POST', { what: 'cancel', spot: v.spots.find((s) => s.name === 'Salsa night').id }, out)
  assert.equal(back.passes, 10)
})
await test('door sheet on the night', async () => {
  time = new Date('2027-03-15T18:00:00')
  const d = await ok('/api/door')
  assert.deepEqual(d.sheets[0].counts, { lead: 5, follow: 1, either: 1 })
  const p = d.sheets[0].people[0]
  await ok(`/api/spots/${p.id}/came`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/spots/${p.id}/came`, 'POST', {})
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('class_places', {})).content[0].text; assert.ok(t.includes('Swing class') && !t.includes('@')) })
await h.screens([['Dancers', 'ana'], ['Admin', 'API keys'], ['Door', 'ana']], { start: '/?admin', publicPages: ['/?me=' + token] })
await h.done()
