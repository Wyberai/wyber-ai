import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, B, other
const out = { cookie: '' }
const ask = async (boat, length, draught) => (await ok('/api/public/boats', 'POST', { owner: 'O', boat, length, draught, term: 'Annual berth', phone: '1', email: 'o@example.test' }, out)).token
const office = () => ok('/api/office')
const get_ = async (name) => (await office()).boats.find((x) => x.boat === name)
const act = (bid, v) => ok(`/api/boats/${bid}`, 'POST', v, { cookie: sam })
const no = (bid, v) => refused(409, `/api/boats/${bid}`, 'POST', v)
const say = (t, v) => ok('/api/public/boat/' + t, 'POST', v, out)
const nosay = (t, v) => refused(409, '/api/public/boat/' + t, 'POST', v, out)
const lift = { what: 'lift', date: '2027-04-06', time: '10:00', job: 'Lift and wash' }

await test('only berths deep and long enough', async () => {
  token = await ask('Deep', 9, 1.7)
  other = await ask('Twin', 9, 1.7)
  sam = await h.staff()
  assert.deepEqual((await get_('Deep')).fits, ['B1', 'B2', 'B3', 'C1', 'C2'])
  B = (await get_('Deep')).id
  await no(B, { what: 'offer', berth: 'A1', fee: 1000 })
  await act(B, { what: 'offer', berth: 'B3', fee: 200000 })
  await no((await get_('Twin')).id, { what: 'offer', berth: 'B3', fee: 1000 })
})
await test('offers lapse after a week', async () => {
  time = new Date('2027-03-18T09:00:00')
  await nosay(token, { what: 'accept' })
  assert.equal((await get_('Deep')).state, 'lapsed')
  await act(B, { what: 'offer', berth: 'B3', fee: 200000 })
  await say(token, { what: 'accept' })
})
await test('no arrival without insurance', async () => {
  await no(B, { what: 'arrive' })
  await refused(400, '/api/public/boat/' + token, 'POST', { what: 'insurance', until: '2027-01-01' }, out)
  await say(token, { what: 'insurance', until: '2028-01-01' })
  await act(B, { what: 'arrive' })
})
await test('one boat on the crane at a time', async () => {
  await nosay(other, lift)
  const v = await say(token, lift)
  assert.equal(v.lifts.length, 1)
  await nosay(token, lift)
  await nosay(token, { ...lift, date: '2027-04-04' })
  await refused(409, `/api/lifts/${v.lifts[0].id}/done`, 'POST', {})
  await ok('/api/watch', 'POST', { boat: B, note: 'Fender adrift, retied', tell: true }, { cookie: sam })
  assert.ok((await ok('/api/public/boat/' + token, 'GET', null, out)).seen[0].note.includes('Fender'))
  await no(B, { what: 'leave' })
  await act(B, { what: 'paid' })
  await act(B, { what: 'leave' })
  assert.ok((await office()).berths.find((x) => x.code === 'B3').boat === null)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('free_berths', {})).content[0].text; assert.ok(t.includes('A1') && !t.includes('@')) })
await h.screens([['Pontoon', 'Crane diary'], ['Watch', 'Fender adrift'], ['Admin', 'API keys'], ['Boats', 'Twin']], { start: '/?admin', publicPages: ['/?boat=' + token] })
await h.done()
