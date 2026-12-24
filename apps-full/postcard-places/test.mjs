import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let K, L, sam, token
const out = { cookie: '' }
const data = (cookie) => ok('/api/places', 'GET', null, cookie ? { cookie } : {})

await test('places kept, most wanted first', async () => {
  await refused(400, '/api/places', 'POST', { name: 'x', photo: 'data:text/html;base64,aa' })
  await ok('/api/places', 'POST', { name: 'Alps', months: [1, 2, 13] })
  await ok('/api/places', 'POST', { name: 'Kyoto', country: 'Japan', months: [11], why: 'Gardens' })
  sam = await h.staff()
  K = (await data()).places.find((p) => p.name === 'Kyoto').id
  await ok(`/api/places/${K}/vote`, 'POST', {})
  await ok(`/api/places/${K}/vote`, 'POST', {}, { cookie: sam })
  const d = await data()
  L = d.places[1].id
  assert.deepEqual([d.places.map((p) => p.name), d.places[0].votes, d.places[1].months], [['Kyoto', 'Alps'], 2, [1, 2]])
  await ok(`/api/places/${K}/vote`, 'POST', {})
  assert.equal((await data()).places[0].votes, 1)
})
await test('booked then visited', async () => {
  await refused(400, `/api/places/${K}/book`, 'POST', { date: '2027-01-01' })
  await ok(`/api/places/${K}/book`, 'POST', { date: '2027-11-02' })
  assert.equal((await data()).places.find((p) => p.id === K).stage, 'booked')
  await refused(400, `/api/places/${K}/visited`, 'POST', { date: '2027-11-02' })
  await ok(`/api/places/${K}/visited`, 'POST', { memory: 'Maples' })
  await refused(409, `/api/places/${K}/book`, 'POST', { date: '2027-11-02' })
})
await test('a postcard shows one place and can be taken back', async () => {
  await ok(`/api/places/${K}/share`, 'POST', {})
  token = (await data()).places.find((p) => p.id === K).share
  const p = await ok('/api/public/postcard/' + token, 'GET', null, out)
  assert.deepEqual([p.name, p.memory, JSON.stringify(p).includes('Alps'), 'cost' in p], ['Kyoto', 'Maples', false, false])
  await ok(`/api/places/${K}/share`, 'POST', { off: true })
  await refused(404, '/api/public/postcard/' + token, 'GET', null, out)
  await ok(`/api/places/${K}/share`, 'POST', {})
  token = (await data()).places.find((p) => p.id === K).share
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('where_to_go', { month: 1 })).content[0].text.includes('Alps')); assert.ok(!(await mcp('where_to_go', { month: 6 })).content[0].text.includes('Alps')) })
await h.screens([['Add', 'A new place'], ['Been', 'visited'], ['Me⚙', 'home screen'], ['Places', 'Alps']], { publicPages: ['/?card=' + token] })
await h.done()
