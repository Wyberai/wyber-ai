import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, estimate } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = (name, work = 'Lime repointing') => ({ name, work, about: 'a', address: name + ' Barn', phone: '1', email: 'f@example.test' })
const act = (b) => ok(`/api/projects/${P}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/projects/${P}`, 'POST', b)
const see = () => ok('/api/public/project/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/project/' + token, 'POST', b, out)
const stage = async (i) => (await ok('/api/yard')).projects.find((p) => p.id === P).stages[i].id
const price = { what: 'price', length: 6, height: 2, stone: 'Sandstone', price: 100001 }

await test('materials from the face area', async () => {
  assert.deepEqual([estimate('Dry stone wall', 10, 1.2).tonnes, estimate('Lime repointing', 6, 2).lime, estimate('Hearth', 2, 1).sand], [15, 3, 4])
  token = (await ok('/api/public/enquiries', 'POST', body('Ann'), out)).token
})
await test('visit before price; stages add up', async () => {
  sam = await h.staff()
  P = (await ok('/api/yard')).projects[0].id
  await no(409, price)
  await act({ what: 'visit', date: '2027-03-11' })
  await no(409, price)
  time = new Date('2027-03-11T09:00:00')
  await act(price)
  const v = await see()
  assert.equal(v.stages.reduce((n, s) => n + s.amount, 0), 100001)
  await no(409, { what: 'paid', stage: await stage(0) })
})
await test('panel needs the deposit and the customer’s approval', async () => {
  await no(409, { what: 'panel', note: 'n' })
  await say({ what: 'accept' })
  await no(409, { what: 'panel', note: 'n' })
  await act({ what: 'paid', stage: await stage(0) })
  await act({ what: 'panel', note: 'One square metre by the gate' })
  await say({ what: 'change', note: 'Flush, not proud' })
  await refused(409, '/api/public/project/' + token, 'POST', { what: 'approve' }, out)
  await act({ what: 'panel', note: 'Rebuilt flush' })
  await no(409, { what: 'day', low: 9, note: 'n' })
  await say({ what: 'approve' })
})
await test('no lime in the cold, last payment finishes', async () => {
  await no(409, { what: 'built' })
  await no(409, { what: 'day', low: 1, note: 'n' })
  await no(409, { what: 'paid', stage: await stage(2) })
  await act({ what: 'day', low: 8, note: 'East face pointed' })
  await act({ what: 'built' })
  await act({ what: 'paid', stage: await stage(1) })
  await act({ what: 'paid', stage: await stage(2) })
  assert.equal((await see()).state, 'finished')
  await no(409, { what: 'drop' })
  token = (await ok('/api/public/enquiries', 'POST', body('Zed', 'Gate piers'), out)).token
  P = (await ok('/api/yard')).projects.find((p) => p.name === 'Zed').id
  await act({ what: 'visit', date: '2027-03-11' }); await act(price)
  await say({ what: 'accept' }); await act({ what: 'paid', stage: await stage(0) })
  await act({ what: 'panel', note: 'p' }); await say({ what: 'approve' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('materials_estimate', { work: 'Dry stone wall', length: 10, height: 1 })).content[0].text; assert.ok(t.includes('12')) })
await h.screens([['Money due', 'Sample panel approved'], ['Admin', 'API keys'], ['Jobs', 'Zed Barn']], { start: '/?admin', publicPages: ['/?stone=' + token] })
await h.done()
