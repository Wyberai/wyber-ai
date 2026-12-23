import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let P, S, sam
const map = () => ok('/api/map')

await test('flavours once per parlour', async () => {
  await ok('/api/parlours', 'POST', { name: 'Baldi', town: 'Whitby' })
  P = (await map()).parlours[0].id
  await ok('/api/scoops', 'POST', { parlour: P, flavour: 'Mint' })
  await refused(409, '/api/scoops', 'POST', { parlour: P, flavour: ' mint ' })
  await ok('/api/scoops', 'POST', { parlour: P, flavour: 'Lemon' })
  S = (await map()).scoops.find((s) => s.flavour === 'mint').id
})
await test('queue then score, two people average', async () => {
  await ok(`/api/scoops/${S}/queue`, 'POST', {})
  await refused(409, `/api/scoops/${S}/queue`, 'POST', {})
  await refused(400, `/api/scoops/${S}/taste`, 'POST', { score: 11 })
  await ok(`/api/scoops/${S}/taste`, 'POST', { score: 6 })
  await ok(`/api/scoops/${S}/taste`, 'POST', { score: 8 })
  sam = await h.staff()
  await ok(`/api/scoops/${S}/taste`, 'POST', { score: 9 }, { cookie: sam })
  const d = await map()
  const s = d.scoops.find((x) => x.id === S)
  assert.deepEqual([s.score, s.tastes.length, s.stage, d.count, d.board[0]], [8.5, 2, 'tasted', 1, S])
})
await test('tasted scoops stay', async () => { await refused(409, `/api/scoops/${S}`, 'DELETE'); await ok(`/api/scoops/${(await map()).scoops.find((s) => s.flavour === 'lemon').id}`, 'DELETE') })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('best_scoops', {})).content[0].text.includes('mint')) })
await h.screens([['Best', 'Scoops you tasted'], ['Parlours', 'Add a parlour'], ['Me⚙', 'home screen'], ['List', 'Want to try']])
await h.done()
