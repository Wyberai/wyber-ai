import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T20:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let P, sam
const basket = (cookie) => ok('/api/basket', 'GET', null, cookie ? { cookie } : {})
const project = async () => (await basket()).projects.find((p) => p.id === P)
const count = (by) => ok(`/api/projects/${P}/count`, 'POST', { by })

await test('a project and its rows', async () => {
  await ok('/api/projects', 'POST', { name: 'Scarf', rows: 20, repeat: 4 })
  P = (await basket()).projects[0].id
  await refused(409, `/api/projects/${P}/finish`, 'POST', {})
  await refused(409, `/api/projects/${P}/count`, 'POST', { by: -1 })
  await count(1)
  time = new Date('2027-03-10T20:05:00'); await count(1)
  time = new Date('2027-03-10T22:00:00'); await count(3)
  const p = await project()
  assert.deepEqual([p.stage, p.row, p.seconds, p.inRepeat, p.repeats, p.percent], ['on hooks', 5, 300, 2, 1, 25])
  await refused(409, `/api/projects/${P}/count`, 'POST', { by: 100 })
})
await test('notes show on their row and each repeat', async () => {
  await ok(`/api/projects/${P}/note`, 'POST', { row: 6, every: 4, words: 'Cable' })
  await ok(`/api/projects/${P}/note`, 'POST', { row: 8, words: 'Buttonhole' })
  assert.deepEqual((await project()).now, ['Cable'])
  await count(2)
  assert.deepEqual((await project()).now, ['Buttonhole'])
  await count(2)
  assert.deepEqual((await project()).now, ['Cable'])
})
await test('projects are personal', async () => {
  sam = await h.staff()
  assert.equal((await basket(sam)).projects.length, 0)
  const note = (await project()).notes[0].id
  await refused(404, `/api/projects/${P}/count`, 'POST', { by: 1 }, { cookie: sam })
  await refused(404, '/api/notes_/' + note, 'DELETE', null, { cookie: sam })
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok((await mcp('on_my_needles', {})).content[0].text.includes('Scarf')) })
await test('cast off', async () => { await ok(`/api/projects/${P}/finish`, 'POST', {}); await refused(409, `/api/projects/${P}/count`, 'POST', { by: 1 }); await ok('/api/projects', 'POST', { name: 'Hat' }) })
await h.screens([['Projects', 'New project'], ['Me⚙', 'home screen'], ['Count', 'Hat']])
await h.done()
