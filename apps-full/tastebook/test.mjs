import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T20:00:00') })
const { test, ok, refused } = h
await h.owner()
let P, sam, token
const out = { cookie: '' }
const book = () => ok('/api/book')
const meal = (dish, score, again) => ok('/api/meals', 'POST', { place: P, dish, score, again, note: 'private note' })

await test('want, tried, loved', async () => {
  P = (await ok('/api/places', 'POST', { name: 'Pina', area: 'Old', cuisine: 'Italian' })).id
  assert.equal((await ok('/api/places', 'POST', { name: 'Pina', area: 'Old' })).id, P)
  assert.equal((await book()).places[0].stage, 'want')
  await refused(400, '/api/meals', 'POST', { place: P, dish: 'x', score: 9 })
  await refused(400, '/api/meals', 'POST', { place: P, dish: 'x', score: 3, date: '2027-04-01' })
  await meal('Soup', 3, false)
  assert.equal((await book()).places[0].stage, 'tried')
  await meal('Ragu', 5, true)
  const p = (await book()).places[0]
  assert.deepEqual([p.stage, p.score], ['loved', 4])
})
await test('the pick avoids the merely tried', async () => {
  await ok('/api/places', 'POST', { name: 'Bao', cuisine: 'taiwanese' })
  assert.equal((await ok('/api/pick')).place.name, 'Bao')
  assert.equal((await ok('/api/pick?cuisine=italian')).place.name, 'Pina')
})
await test('friends see favourites only', async () => {
  sam = await h.staff()
  await refused(403, '/api/share', 'POST', {}, { cookie: sam })
  await ok('/api/share', 'POST', {})
  token = (await book()).share
  const v = await ok('/api/public/favourites/' + token, 'GET', null, out)
  assert.deepEqual([v.places.map((p) => p.name), v.places[0].order, JSON.stringify(v).includes('private')], [['Pina'], 'Ragu', false])
  await ok('/api/share', 'POST', { off: true })
  await refused(404, '/api/public/favourites/' + token, 'GET', null, out)
  await ok('/api/share', 'POST', {})
  token = (await book()).share
})
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_to_try', { name: 'Fig' }); assert.ok((await mcp('where_to_eat', {})).content[0].text.includes('Fig')) })
await h.screens([['Add', 'A place to try'], ['Share', 'Favourites for friends'], ['Me⚙', 'home screen'], ['Places', 'Pina']], { publicPages: ['/?fav=' + token] })
await h.done()
