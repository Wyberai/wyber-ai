import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let tokens = [], sam
const out = { cookie: '' }
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const reg = async (dog) => { const f = await ok('/api/public/house', 'GET', null, out); return (await ok('/api/public/dogs', 'POST', { dog, owner: 'O', size: 'Small', meet: f.meets[0], food: 'f', vet: 'v', phone: '1', email: `${dog}@example.test` }, out)).token }
const home = () => ok('/api/home')
const ask = { what: 'ask', kind: 'stay', arrive: '2027-04-02', leave: '2027-04-05' }
const post = (t, b) => ok('/api/public/dog/' + t, 'POST', b, out)
const no = (t, b) => refused(409, '/api/public/dog/' + t, 'POST', b, out)

await test('meet first, one visit a day', async () => {
  for (let i = 0; i < 5; i++) tokens.push(await reg('d' + i))
  assert.equal(new Set((await home()).dogs.map((d) => d.meet)).size, 5)
  await no(tokens[0], ask)
  sam = await h.staff()
  for (const d of (await home()).dogs) await ok(`/api/dogs/${d.id}`, 'POST', { what: 'welcome', vaccinated: '2027-04-30' }, { cookie: sam })
  await no(tokens[0], { ...ask, arrive: '2027-04-29', leave: '2027-05-03' })
})
await test('four dogs at most', async () => {
  for (const t of tokens) await post(t, ask)
  await no(tokens[0], ask)
  const stays = (await home()).stays
  for (const s of stays.slice(0, 4)) await ok(`/api/stays/${s.id}`, 'POST', { what: 'confirm' }, { cookie: sam })
  await refused(409, `/api/stays/${stays[4].id}`, 'POST', { what: 'confirm' })
  assert.equal(stays[0].price, 11400)
  const late = await reg('late')
  const d = (await home()).dogs.find((x) => x.name === 'late')
  await ok(`/api/dogs/${d.id}`, 'POST', { what: 'welcome', vaccinated: '2027-04-30' })
  await no(late, { what: 'ask', kind: 'day', arrive: '2027-04-03' })
  await post(late, { what: 'ask', kind: 'day', arrive: '2027-04-05' })
})
await test('notes and photos while away', async () => {
  const s = (await home()).stays.find((x) => x.name === 'd0')
  await refused(409, `/api/stays/${s.id}/note`, 'POST', { note: 'x' })
  time = new Date('2027-04-03T12:00:00')
  await refused(400, `/api/stays/${s.id}/note`, 'POST', { note: 'x', photo: 'javascript:alert(1)' })
  await ok(`/api/stays/${s.id}/note`, 'POST', { note: 'Slept', ate: true, photo: PIXEL }, { cookie: sam })
  await ok(`/api/stays/${s.id}/note`, 'POST', { note: 'Slept well', ate: true }, { cookie: sam })
  const n = (await ok('/api/public/dog/' + tokens[0], 'GET', null, out)).stays[0].diary
  assert.deepEqual([n.length, n[0].note, n[0].photo === PIXEL], [1, 'Slept well', true])
  await ok(`/api/stays/${s.id}`, 'POST', { what: 'home' }, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('house_week', {})).content[0].text; assert.ok(t.includes('2027-04-03') && !t.includes('@')) })
await h.screens([['Dogs', 'late'], ['Admin', 'Price a night'], ['House', 'd1']], { start: '/?admin', publicPages: ['/?dog=' + tokens[0]] })
await h.done()
