import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = async (name, extra) => { const s = (await ok('/api/public/practice', 'GET', null, out)).slots[0]; return { name, history: 'poor sleep', medicines: '', allergies: '', consent: true, how: 'Online', born: '1980-01-01', date: s.date, time: s.time, phone: '1', email: 'c@example.test', ...extra } }
const data = () => ok('/api/dispensary')
const act = (b) => ok(`/api/clients/${C}`, 'POST', b, { cookie: sam })
const blend = (extra) => ({ what: 'blend', herbs: ['St John\'s wort'], directions: 'a cup', price: 1200, weeks: 4, repeats: 1, ...extra })
const see = () => ok('/api/public/client/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/client/' + token, 'POST', b, out)

await test('history and consent first', async () => {
  await refused(400, '/api/public/clients', 'POST', await body('x', { consent: false }), out)
  await refused(400, '/api/public/clients', 'POST', await body('x', { born: '2020-01-01' }), out)
  token = (await ok('/api/public/clients', 'POST', await body('Ann', { medicines: 'the pill', history: 'chest pain at night' }), out)).token
  sam = await h.staff()
  const c = (await data()).clients[0]
  C = c.id
  assert.equal(c.flags.length, 2)
})
await test('a caution must be answered', async () => {
  await refused(409, `/api/clients/${C}`, 'POST', blend())
  await refused(400, `/api/clients/${C}`, 'POST', blend({ herbs: ['Foxglove'] }))
  await act(blend({ checked: 'Spoke to GP, pill is a coil now' }))
  assert.equal((await see()).blends.length, 1)
})
await test('repeats need it sent, and stop when medicines change', async () => {
  const b = (await see()).blends[0].id
  await refused(409, '/api/public/client/' + token, 'POST', { what: 'repeat', blend: b }, out)
  await act({ what: 'sent' })
  await say({ what: 'repeat', blend: b })
  await act({ what: 'sent' })
  assert.equal((await see()).blends[0].repeats, 0)
  await act(blend({ herbs: ['Lemon balm'] , checked: '' }))
  await act({ what: 'sent' })
  const v = await say({ what: 'medicines', medicines: 'warfarin' })
  assert.equal(v.blends[0].repeats, 0)
})
await test('referral stops blends', async () => {
  await act({ what: 'refer', referral: 'Chest pain: see your GP this week' })
  await refused(409, `/api/clients/${C}`, 'POST', blend({ herbs: ['Nettle'] }))
  assert.equal((await see()).state, 'referred')
  await act({ what: 'lift' })
  await say({ what: 'checkin', score: 6, note: 'better' })
  const s = (await see()).slots[0]
  await say({ what: 'follow', date: s.date, time: s.time })
  assert.equal((await see()).state, 'booked')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('herb_cautions', {})).content[0].text; assert.ok(t.includes('Valerian') && !t.includes('Ann')) })
await h.screens([['Dispensary', 'Chamomile'], ['Admin', 'API keys'], ['Clients', 'Ann']], { start: '/?admin', publicPages: ['/?client=' + token] })
await h.done()
