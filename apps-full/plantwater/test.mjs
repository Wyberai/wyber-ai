import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-06-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let P, token
const garden = () => ok('/api/garden')

await test('due dates and stages', async () => {
  await ok('/api/plants', 'POST', { name: 'Fern', room: 'Bath', every: 4, last: '2027-06-01' })
  const p = (await garden()).plants[0]
  P = p.id
  assert.deepEqual([p.next, p.stage, p.overdue], ['2027-06-05', 'thirsty', 5])
})
await test('water once, and longer in winter', async () => {
  assert.equal((await ok(`/api/plants/${P}/water`, 'POST', {})).next, '2027-06-14')
  await refused(409, `/api/plants/${P}/water`, 'POST', {})
  time = new Date('2027-12-01T09:00:00')
  assert.equal((await ok(`/api/plants/${P}/water`, 'POST', {})).next, '2027-12-07')
})
await test('still damp stretches the gap', async () => {
  await refused(409, `/api/plants/${P}/damp`, 'POST', {})
  time = new Date('2027-12-07T09:00:00')
  await ok(`/api/plants/${P}/damp`, 'POST', {})
  const p = (await garden()).plants[0]
  assert.deepEqual([p.next, p.every], ['2027-12-09', 5])
})
await test('the minder sees only what is due, only on their dates', async () => {
  await ok('/api/plants', 'POST', { name: 'Cactus', room: 'Office', every: 30 })
  await ok('/api/minders', 'POST', { name: 'Ana', from: '2027-12-09', to: '2027-12-12' })
  token = (await garden()).minders[0].token
  time = new Date('2027-12-09T09:00:00')
  const v = await ok('/api/public/mind/' + token, 'GET', null, { cookie: '' })
  assert.deepEqual(v.plants.map((p) => p.name), ['Fern'])
  const cactus = (await garden()).plants.find((p) => p.name === 'Cactus')
  await refused(409, `/api/public/mind/${token}/water`, 'POST', { plant: cactus.id }, { cookie: '' })
  await ok(`/api/public/mind/${token}/water`, 'POST', { plant: P }, { cookie: '' })
  time = new Date('2027-12-13T09:00:00')
  await refused(404, '/api/public/mind/' + token, 'GET', null, { cookie: '' })
  time = new Date('2027-12-10T09:00:00')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('water_plant', { name: 'cactus' })).content[0].text.includes('2028')) })
await h.screens([['Add', 'Add a plant'], ['Away', 'Going away'], ['Me⚙', 'home screen'], ['Water', 'Fern']], { publicPages: ['/?mind=' + token] })
await h.done()
