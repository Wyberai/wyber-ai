import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, wagon
const out = { cookie: '' }
const free = (party = 2, arrive = '2027-03-20', leave = '2027-03-23') => ok(`/api/public/free?arrive=${arrive}&leave=${leave}&party=${party}`, 'GET', null, out)
const body = (kind, name, extra) => ({ kind, arrive: '2027-03-20', leave: '2027-03-23', adults: 2, children: 0, name, phone: '1', email: 'a@example.test', ...extra })
const book = async (kind, name, extra) => (await ok('/api/public/bookings', 'POST', body(kind, name, extra), out)).token
const act = (t, b) => ok('/api/public/stay/' + t, 'POST', b, out)
const no = (t, b) => refused(409, '/api/public/stay/' + t, 'POST', b, out)
const see = (t = token) => ok('/api/public/stay/' + t, 'GET', null, out)
const round = (date, people) => ({ what: 'round', date, people, wellies: 'UK 6' })

await test('places run out by night', async () => {
  const list = await free()
  assert.equal(list.length, 5)
  wagon = list.find((k) => k.name === 'Shepherd wagon').id
  token = await book(wagon, 'Ann')
  await refused(409, '/api/public/bookings', 'POST', body(wagon, 'Bo'), out)
  assert.equal((await free(5)).length, 2)
  assert.ok((await free(2, '2027-03-23', '2027-03-24')).some((k) => k.id === wagon))
})
await test('the round is for your own mornings, eight places', async () => {
  const barn = (await free(6)).find((k) => k.name === 'Barn loft').id
  const big = await book(barn, 'Big', { adults: 6 })
  assert.deepEqual((await see()).mornings.map((m) => m.date), ['2027-03-21', '2027-03-22', '2027-03-23'])
  await no(token, round('2027-03-20', 1))
  await act(big, round('2027-03-21', 6))
  await act(token, round('2027-03-21', 2))
  const c = await book((await free())[0].id, 'Cy')
  await no(c, round('2027-03-21', 1))
  await act(big, round('2027-03-21', 5))
  await act(c, round('2027-03-21', 1))
})
await test('cancel a week ahead, arrive, pay, leave', async () => {
  sam = await h.staff()
  const d = await ok('/api/farmhouse')
  const ann = d.bookings.find((b) => b.name === 'Ann').id
  const post = (what) => ok(`/api/bookings/${ann}`, 'POST', { what }, { cookie: sam })
  await refused(409, `/api/bookings/${ann}`, 'POST', { what: 'arrived' })
  time = new Date('2027-03-20T16:00:00')
  await no(token, { what: 'cancel' })
  await post('arrived')
  await refused(409, `/api/bookings/${ann}`, 'POST', { what: 'left' })
  await ok('/api/notes', 'POST', { date: '2027-03-21', note: 'Meet at the blue barn' }, { cookie: sam })
  assert.equal((await see()).mornings[0].note, 'Meet at the blue barn')
  await post('paid')
  await post('left')
  token = await book(wagon, 'Zed', { arrive: '2027-04-10', leave: '2027-04-12' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_places', { arrive: '2027-05-01', leave: '2027-05-03' })).content[0].text; assert.ok(t.includes('Bell tent') && !t.includes('@')) })
await h.screens([['Guests', 'Zed'], ['Admin', 'API keys'], ['Round', 'of 8']], { start: '/?admin', publicPages: ['/?stay=' + token] })
await h.done()
