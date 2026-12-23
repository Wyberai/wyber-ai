import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, estimate } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let F, token, sam, X
const out = { cookie: '' }
const roof = { facing: 'South', shade: 'None', pitch: 35, panels: 10, battery: false }
const req = async (address, extra) => (await ok('/api/public/homes', 'POST', { ...roof, survey: F.surveys[0], name: 'N', phone: '1', email: 'n@example.test', address, ...extra }, out)).token
const jobs = async () => (await ok('/api/jobs')).homes
const mine = () => ok('/api/public/home/' + token, 'GET', null, out)
const work = (b, cookie) => ok(`/api/homes/${X}`, 'POST', b, cookie ? { cookie } : {})

await test('estimate says when it is not worth it', async () => {
  const a = estimate(roof)
  assert.deepEqual([a.kw, a.yearly, a.price, a.worth], [4.3, 3870, 580000, true])
  const b = estimate({ ...roof, facing: 'North', shade: 'Quite a lot', pitch: 55 })
  assert.equal(b.worth, false)
  F = await ok('/api/public/firm', 'GET', null, out)
  token = await req('One')
  await req('Two')
  await refused(409, '/api/public/homes', 'POST', { ...roof, survey: F.surveys[0], name: 'N', phone: '1', email: 'n@example.test', address: 'Three' }, out)
})
await test('proposal, acceptance, install steps', async () => {
  sam = await h.staff()
  X = (await jobs()).find((x) => x.address === 'One').id
  await refused(409, '/api/public/home/' + token, 'POST', { what: 'accept' }, out)
  await work({ what: 'propose', panels: 10, yearly: 3600, price: 590000, proposal: 'Clear roof' }, sam)
  await ok('/api/public/home/' + token, 'POST', { what: 'accept' }, out)
  await refused(409, `/api/homes/${X}`, 'POST', { what: 'reading', month: '2027-03', kwh: 1 })
  for (let i = 0; i < 5; i++) await work({ what: 'step' }, sam)
  assert.equal((await mine()).state, 'live')
})
await test('output against the promise', async () => {
  time = new Date('2027-08-10T09:00:00')
  for (const [month, kwh] of [['2027-05', 200], ['2027-06', 210], ['2027-07', 190]]) await work({ what: 'reading', month, kwh }, sam)
  let v = await mine()
  assert.deepEqual([v.behind, v.output[0].expected], [true, 468])
  await work({ what: 'reading', month: '2027-07', kwh: 900 })
  v = await mine()
  assert.equal(v.behind, false)
  assert.equal(v.email, undefined)
})
await test('advise against, and MCP', async () => {
  time = new Date('2027-03-10T09:00:00')
  const two = (await jobs()).find((x) => x.address === 'Two').id
  await ok(`/api/homes/${two}`, 'POST', { what: 'advise_against', proposal: 'Too shaded' })
  const mcp = await h.mcp()
  assert.ok((await mcp('solar_estimate', roof)).content[0].text.includes('3870'))
})
await h.screens([['Installs', 'One'], ['Admin', 'Estimate assumptions'], ['Surveys', 'Two']], { start: '/?admin', publicPages: ['/?roof=' + token] })
await h.done()
