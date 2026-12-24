import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let S
const year = () => ok('/api/year')
const of = async (name) => (await year()).sowings.filter((s) => s.name === name)

await test('dates come from the frost date', async () => {
  await ok('/api/frost', 'POST', { date: '2027-04-14' })
  await ok('/api/crops', 'POST', { library: 'Lettuce' })
  await ok('/api/crops', 'POST', { name: 'Leek', weeks: -6, place: 'indoors', days: 200 })
  await refused(409, '/api/crops', 'POST', { library: 'Lettuce' })
  const l = await of('Lettuce')
  assert.deepEqual([l.length, l[0].date, l[1].date, l[0].stage, l[2].stage], [8, '2027-03-17', '2027-03-31', 'due', 'planned'])
  assert.equal((await of('Leek'))[0].date, '2027-03-03')
})
await test('sown, then counted', async () => {
  S = (await of('Leek'))[0].id
  await refused(409, `/api/sowings/${S}/up`, 'POST', { up: 1 })
  await ok(`/api/sowings/${S}/sown`, 'POST', { seeds: 20 })
  await refused(409, `/api/sowings/${S}/sown`, 'POST', {})
  await refused(400, `/api/sowings/${S}/up`, 'POST', { up: 21 })
  await ok(`/api/sowings/${S}/up`, 'POST', { up: 15 })
  const s = (await of('Leek'))[0]
  assert.deepEqual([s.stage, s.rate, s.harvest], ['sown', 75, '2027-09-26'])
})
await test('moving the frost moves only what is not sown', async () => {
  await ok('/api/frost', 'POST', { date: '2027-05-12' })
  assert.equal((await of('Lettuce')).find((s) => s.date >= '2027-03-10').date, '2027-04-14')
  assert.equal((await of('Leek'))[0].sown, '2027-03-10')
})
await test('next year, and MCP', async () => {
  await ok('/api/years', 'POST', { year: 2028 })
  await ok('/api/frost', 'POST', { date: '2027-04-07' })
  const mcp = await h.mcp()
  assert.ok((await mcp('sow_this_week', {})).content[0].text.includes('Lettuce'))
})
await h.screens([['Sown', 'Leek'], ['Crops', 'Your own crop'], ['Me⚙', 'home screen'], ['This week', 'to sow']])
await h.done()
