import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let walker, a, b, rex, fifi
const view = (t) => ok('/api/public/me/' + t, 'GET', null, out)
const send = (t, body, status) => (status ? refused(status, '/api/public/me/' + t, 'POST', body, out) : ok('/api/public/me/' + t, 'POST', body, out))
const join = async (name) => (await ok('/api/public/register', 'POST', { name, email: name + '@example.test', phone: '1', address: 'a' }, out)).token
const dog = async (t, name, until = '2027-06-01') => (await send(t, { action: 'dog', name, breed: 'x', care: 'c', vet: 'v', vaccinated_until: until })).dogs.find((d) => d.name === name).id
const book = (t, d, date, status, slot = '09:00') => send(t, { action: 'book', dog: d, walker, date, slot }, status)

await test('a meet-and-greet and valid vaccinations come first', async () => {
  await ok('/api/walkers', 'POST', { name: 'W', about: 'a', slots: '09:00, 12:00', days: '1,2,3,4,5', max_dogs: 2, price: 1500 })
  walker = (await ok('/api/round')).walkers[0].id
  ;[a, b] = [await join('amy'), await join('bob')]
  rex = await dog(a, 'Rex'); fifi = await dog(b, 'Fifi', '2027-03-03')
  await book(a, rex, '2027-03-02', 409)
  await ok(`/api/dogs/${rex}/met`, 'POST', {})
  await ok(`/api/dogs/${fifi}/met`, 'POST', {})
  await book(b, fifi, '2027-03-04', 409)
  await book(a, rex, '2027-03-06', 409)
})
await test('walk limits and dogs that clash', async () => {
  await book(a, rex, '2027-03-02')
  await ok('/api/clashes', 'POST', { a: rex, b: fifi, why: 'snaps' })
  await book(b, fifi, '2027-03-02', 409)
  await book(b, fifi, '2027-03-02', 0, '12:00')
  const spare = await dog(a, 'Spare'), third = await dog(b, 'Third')
  await ok(`/api/dogs/${spare}/met`, 'POST', {}); await ok(`/api/dogs/${third}/met`, 'POST', {})
  await book(a, spare, '2027-03-02')
  await book(b, third, '2027-03-02', 409)
})
await test('late cancellations are refused', async () => {
  time = new Date('2027-03-01T20:00:00')
  await send(a, { action: 'cancel', walk: (await view(a)).walks.find((w) => w.dog === 'Rex').id }, 409)
})
await test('out and home with a note, on the day only', async () => {
  const w = (await ok('/api/round?date=2027-03-02')).walks.find((x) => x.dog_name === 'Rex')
  await refused(409, `/api/walks/${w.id}/step`, 'POST', {})
  time = new Date('2027-03-02T09:05:00')
  await ok(`/api/walks/${w.id}/step`, 'POST', {})
  await refused(400, `/api/walks/${w.id}/step`, 'POST', {})
  await ok(`/api/walks/${w.id}/step`, 'POST', { note: 'Good boy' })
  assert.equal((await view(a)).walks.find((x) => x.dog === 'Rex').note, 'Good boy')
  const owing = (await ok('/api/round')).owing
  assert.equal(owing[0].total, 1500)
  await ok(`/api/owners/${owing[0].id}/paid`, 'POST', {})
  const pub = JSON.stringify(await ok('/api/public/walkers', 'GET', null, out))
  assert.ok(!pub.includes('Rex') && !pub.includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('todays_round', {})).content[0].text.includes('Rex')) })
await h.screens([['Dogs', 'Do not walk together'], ['Settings', 'Webhooks'], ['Round', 'Rex']], { publicPages: ['/?walkers', '/?me=' + a] })
await h.done()
