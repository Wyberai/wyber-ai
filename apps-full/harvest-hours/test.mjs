import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-09-08T07:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, B, token, other, row
const out = { cookie: '' }
const farm = () => ok('/api/farm')
const at = (hhmm) => { time = new Date(`2027-09-08T${hhmm}:00`) }
const picking = async (pid) => (await farm()).pickers.find((p) => p.id === pid).picking

await test('clock on before picking, one picker to a row', async () => {
  await ok('/api/pickers', 'POST', { name: 'Ana' })
  await ok('/api/pickers', 'POST', { name: 'Bram' })
  ;[{ id: A, token }, { id: B, token: other }] = (await farm()).pickers
  await refused(409, `/api/pickers/${A}/row`, 'POST', { block: 'N', row: 1 })
  await ok(`/api/pickers/${A}/on`, 'POST', {})
  await ok(`/api/pickers/${B}/on`, 'POST', {})
  await refused(409, `/api/pickers/${A}/on`, 'POST', {})
  await ok(`/api/pickers/${A}/row`, 'POST', { block: 'N', row: 1 })
  await refused(409, `/api/pickers/${B}/row`, 'POST', { block: 'N', row: 1 })
  await ok(`/api/pickers/${B}/row`, 'POST', { block: 'N', row: 2 })
})
await test('tip, weigh, and only your own row', async () => {
  row = (await picking(A)).id
  await refused(409, `/api/pickers/${A}/off`, 'POST', {})
  await refused(409, `/api/rows_/${row}/weigh`, 'POST', { grams: 1000 })
  await refused(404, '/api/public/picker/' + other, 'POST', { what: 'tip', row }, out)
  await ok('/api/public/picker/' + token, 'POST', { what: 'tip', row }, out)
  await ok(`/api/rows_/${row}/weigh`, 'POST', { grams: 300000 })
  await ok(`/api/rows_/${(await picking(B)).id}/tip`, 'POST', {})
  const theirs = (await farm()).rows.find((r) => r.picker === B)
  await ok(`/api/rows_/${theirs.id}/weigh`, 'POST', { grams: 20000 })
})
await test('piece pay, topped up to the minimum', async () => {
  at('15:30')
  await refused(400, `/api/pickers/${A}/off`, 'POST', { rest: 600 })
  await ok(`/api/pickers/${A}/off`, 'POST', { rest: 30 })
  await ok(`/api/pickers/${B}/off`, 'POST', { rest: 30 })
  await ok('/api/rates', 'POST', { rate: 50, minimum: 1250 })
  const s = (await farm()).sheet
  assert.deepEqual(s.map((r) => [r.minutes, r.piece, r.topUp, r.pay]), [[480, 12000, 0, 12000], [480, 800, 9200, 10000]])
  assert.equal((await ok('/api/export/2027-09-06')).rows.length, 3)
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('week_pay', {})).content[0].text.includes('Bram')) })
await h.screens([['Scale', 'Nothing waiting'], ['Pay', 'Rates'], ['Me⚙', 'home screen'], ['Field', 'Ana']], { publicPages: ['/?picker=' + token] })
await h.done()
