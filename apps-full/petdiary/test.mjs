import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T12:00:00') })
const { test, ok, refused } = h
await h.owner()
let P, sam
const home = async () => (await ok('/api/home')).pets[0]

await test('a dog gets walks; late ones show', async () => {
  await ok('/api/pets', 'POST', { name: 'Biscuit', kind: 'Dog', food: 'One scoop' })
  const p = await home()
  P = p.id
  assert.deepEqual(p.today.map((r) => [r.label, r.stage]), [['Breakfast', 'missed'], ['Morning walk', 'missed'], ['Evening walk', 'due'], ['Dinner', 'due']])
})
await test('nobody feeds the dog twice', async () => {
  const r = (await home()).today[0]
  await ok(`/api/routine/${r.id}/tick`, 'POST', {})
  sam = await h.staff()
  await refused(409, `/api/routine/${r.id}/tick`, 'POST', {}, { cookie: sam })
  await ok(`/api/routine/${r.id}/tick`, 'POST', { undo: true })
  await ok(`/api/routine/${r.id}/tick`, 'POST', {}, { cookie: sam })
  const t = (await home()).today[0]
  assert.deepEqual([t.stage, t.by, t.time], ['done', 'Sam Staff', '12:00'])
})
await test('dues repeat, weights are kept', async () => {
  await ok(`/api/pets/${P}/dues`, 'POST', { label: 'Flea', due: '2027-03-01', every: 30 })
  await ok(`/api/pets/${P}/dues`, 'POST', { label: 'Jab', due: '2027-03-20' })
  let p = await home()
  assert.deepEqual([p.dues[0].overdue, p.dues[1].soon], [true, true])
  for (const d of p.dues) await ok(`/api/dues/${d.id}/done`, 'POST', {})
  await refused(400, `/api/pets/${P}/notes`, 'POST', {})
  await ok(`/api/pets/${P}/notes`, 'POST', { kg: '12.5' })
  p = await home()
  assert.deepEqual([p.dues.map((d) => d.due), p.weights[0].grams, p.notes.length], [['2027-04-09'], 12500, 3])
})
await test('a sitter sees today, not the history', async () => {
  const v = await ok('/api/public/sitter/' + (await home()).share, 'GET', null, { cookie: '' })
  assert.deepEqual([v.today[0].stage, JSON.stringify(v).includes('Sam'), 'notes' in v], ['done', false, false])
  const mcp = await h.mcp()
  assert.ok((await mcp('pet_care_today', {})).content[0].text.includes('Morning walk'))
})
const share = (await home()).share
await h.screens([['Health', 'Coming due'], ['Pets', 'Add a pet'], ['Me⚙', 'home screen'], ['Today', 'Biscuit']], { publicPages: ['/?sitter=' + share] })
await h.done()
