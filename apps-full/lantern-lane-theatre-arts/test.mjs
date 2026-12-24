import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-13T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, G
const out = { cookie: '' }
const sign = (child, age, extra) => ok('/api/public/children', 'POST', { child, age, parent: 'Pat', email: `${child}@example.test`, phone: '1', pickup: 'Pat, Gran Jo', ...extra }, out)
const act = (t, b) => ok('/api/public/child/' + t, 'POST', b, out)
const see = (t = token) => ok('/api/public/child/' + t, 'GET', null, out)
const junior = async () => (await ok('/api/office')).groups[1]
const cid = async (n) => (await junior()).children.find((c) => c.name === n).id
const staffAct = async (name, b) => ok(`/api/children/${await cid(name)}`, 'POST', b, { cookie: sam })
const stop = async (name, b) => refused(409, `/api/children/${await cid(name)}`, 'POST', b)
const cast = (b) => ok(`/api/groups/${G}`, 'POST', b, { cookie: sam })
const noCast = () => refused(409, `/api/groups/${G}`, 'POST', { what: 'publish' })

await test('a full group has a waiting list that moves up', async () => {
  token = (await sign('mina', 9)).token
  await refused(409, '/api/public/children', 'POST', { child: 'Mina', age: 9, parent: 'p', email: 'mina@example.test', phone: '1', pickup: 'p' }, out)
  for (let i = 0; i < 17; i++) await sign('j' + i, 8)
  const late = await sign('late', 10)
  assert.equal(late.state, 'waiting')
  const first = await sign('tiny', 5)
  assert.equal(first.state, 'trial')
  await act(token, { what: 'leave' })
  assert.equal((await see(late.token)).state, 'trial')
  token = late.token
})
await test('only listed people collect', async () => {
  sam = await h.staff()
  G = (await junior()).id
  await stop('late', { what: 'out', collected: 'Pat' })
  await staffAct('late', { what: 'in' })
  await stop('late', { what: 'out', collected: 'Uncle Sid' })
  await staffAct('late', { what: 'out', collected: 'gran jo' })
  assert.equal((await see()).attended, 1)
})
await test('every child gets a line before the cast goes out', async () => {
  await noCast()
  await cast({ what: 'show', show: 'The Keeper' })
  await act(token, { what: 'join' })
  const other = (await junior()).children.find((c) => c.name === 'j0').id
  await refused(409, `/api/children/${other}`, 'POST', { what: 'part', part: 'x', lines: 1 })
  await noCast()
  await refused(400, `/api/children/${await cid('late')}`, 'POST', { what: 'part', part: 'Gull', lines: 0 })
  await staffAct('late', { what: 'part', part: 'Gull', lines: 3 })
  assert.equal((await see()).part, '')
  await cast({ what: 'publish' })
  assert.equal((await see()).part, 'Gull')
  await staffAct('late', { what: 'paid' })
  await stop('late', { what: 'paid' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('group_places', {})).content[0].text; assert.ok(t.includes('Tiny actors') && !t.includes('@') && !t.includes('mina')) })
await h.screens([['Show', 'The show'], ['Admin', 'API keys'], ['Register', 'late']], { start: '/?admin', publicPages: ['/?child=' + token] })
await h.done()
