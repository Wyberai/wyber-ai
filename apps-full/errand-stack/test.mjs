import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let A, sam
const data = () => ok('/api/errands')
const add = (what, street, extra = {}) => ok('/api/errands', 'POST', { what, street, ...extra })

await test('streets are made once and ordered', async () => {
  await add('Books', 'Church Lane')
  await add('Bread', 'High Street', { every: 7 })
  await add('Meds', 'high street')
  await add('Later', 'Mill Road', { due: '2027-03-20' })
  let d = await data()
  assert.deepEqual([d.streets.map((s) => s.name), d.round.map((s) => s.errands.length)], [['Church Lane', 'High Street', 'Mill Road'], [1, 2]])
  await ok(`/api/streets/${d.streets[1].id}/move`, 'POST', { up: true })
  await refused(409, `/api/streets/${d.streets[1].id}/move`, 'POST', { up: true })
  d = await data()
  assert.equal(d.round[0].name, 'High Street')
  A = d.errands.find((e) => e.what === 'Bread').id
})
await test('one person claims, repeats come back', async () => {
  sam = await h.staff()
  await ok(`/api/errands/${A}/claim`, 'POST', {}, { cookie: sam })
  await refused(409, `/api/errands/${A}/claim`, 'POST', {})
  await ok(`/api/errands/${A}/release`, 'POST', {})
  await refused(409, `/api/errands/${A}/release`, 'POST', {}, { cookie: sam })
  await ok(`/api/errands/${A}/sorted`, 'POST', {})
  await refused(409, `/api/errands/${A}/sorted`, 'POST', {})
  const bread = (await data()).errands.filter((e) => e.what === 'Bread')
  assert.deepEqual(bread.map((e) => [e.state, e.due]), [['sorted', '2027-03-10'], ['listed', '2027-03-17']])
})
await test('the future joins the round when due', async () => { time = new Date('2027-03-21T09:00:00'); const d = await data(); assert.equal(d.round.some((s) => s.name === 'Mill Road'), true); assert.equal(d.errands.find((e) => e.what === 'Books').late, true); time = new Date('2027-03-10T09:00:00') })
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('add_errand', { what: 'Stamps', street: 'High Street' }); assert.ok((await mcp('todays_round', {})).content[0].text.includes('Stamps')) })
await h.screens([['All', 'New errand'], ['Order', 'The order you walk them'], ['Me⚙', 'home screen'], ['Round', 'Stamps']])
await h.done()
