import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, J
const out = { cookie: '' }
const act = (b) => ok(`/api/jobs/${J}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/jobs/${J}`, 'POST', b)
const see = () => ok('/api/public/job/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/job/' + token, 'POST', b, out)

await test('an honest no when it will not fit', async () => {
  const r = await ok('/api/public/jobs', 'POST', { name: 'Ann Fry', type: 'Rear dormer', address: '1 Brick St', height: 190, phone: '1', email: 'a@example.test' }, out)
  token = r.token
  assert.equal(r.likely.fits, false)
  sam = await h.staff()
  J = (await ok('/api/yard')).jobs[0].id
  await act({ what: 'survey', height: 190, pitch: 40 })
  assert.equal((await see()).state, 'unsuitable')
  await no({ what: 'quote', price: 100000 })
  await act({ what: 'survey', height: 225, pitch: 40 })
})
await test('fixed price, extras answered, signed', async () => {
  await act({ what: 'quote', price: 4000000, extras: [{ name: 'Ensuite add-on', price: 500000 }, { name: 'Stairs design', price: 90000 }] })
  let v = await see()
  v = await say({ what: 'extra', extra: v.extras[0].id, yes: true })
  assert.equal(v.total, 4500000)
  await refused(400, '/api/public/job/' + token, 'POST', { what: 'accept', signature: 'x' }, out)
  v = await say({ what: 'accept', signature: 'ann fry' })
  assert.deepEqual(v.stages.map((s) => s.amount), [400000, 1200000, 1200000, 800000, 900000])
  assert.equal(v.extras[1].state, 'no')
})
await test('each stage is paid before the next', async () => {
  await no({ what: 'start', date: '2027-04-01' })
  await act({ what: 'paid' })
  await act({ what: 'start', date: '2027-04-01' })
  await act({ what: 'stage', note: 'Steels in' })
  await no({ what: 'stage', note: 'Roof' })
  await act({ what: 'extra', name: 'Replace rotten purlin', price: 80000 })
  const v = await see()
  await say({ what: 'extra', extra: v.extras.at(-1).id, yes: true })
  await refused(409, '/api/public/job/' + token, 'POST', { what: 'extra', extra: v.extras.at(-1).id, yes: false }, out)
  for (const note of ['roof', 'stairs', 'signed off']) { await act({ what: 'paid' }); await act({ what: 'stage', note }) }
  await act({ what: 'paid' })
  const end = await see()
  assert.deepEqual([end.state, end.stages.reduce((n, s) => n + s.amount, 0)], ['done', 4580000])
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('will_it_fit', { type: 'Mansard', height_cm: 200 })).content[0].text; assert.ok(t.includes('true')) })
await h.screens([['Money', 'Nothing outstanding'], ['Admin', 'API keys'], ['Jobs', 'Ann Fry']], { start: '/?admin', publicPages: ['/?job=' + token] })
await h.done()
