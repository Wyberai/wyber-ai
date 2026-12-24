import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, isUrgent } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, C
const out = { cookie: '' }
const body = (name, extra) => ({ name, address: name + ' Mews', pest: 'Mice', signs: 's', pets: true, phone: '1', email: 'h@example.test', ...extra })
const act = (b) => ok(`/api/cases/${C}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/cases/${C}`, 'POST', b)
const see = () => ok('/api/public/case/' + token, 'GET', null, out)
const visit = (method, extra) => ({ what: 'visit', method, activity: 'Some', note: 'n', ...extra })

await test('urgent ones are picked out', async () => {
  assert.deepEqual([isUrgent({ pest: 'Wasp nest', indoors: true }), isUrgent({ pest: 'Rats', business: true }), isUrgent({ pest: 'Ants' })], [true, true, false])
  token = (await ok('/api/public/cases', 'POST', body('Ann'), out)).token
  sam = await h.staff()
  C = (await ok('/api/desk')).cases[0].id
})
await test('price accepted before any visit', async () => {
  await no(409, visit('Traps'))
  await act({ what: 'inspect', price: 9500, gaps: 'Sink pipe - Mortar\nAir brick - Mesh' })
  await no(409, visit('Traps'))
  await ok(`/api/public/case/${token}/accept`, 'POST', {}, out)
  await refused(409, `/api/public/case/${token}/accept`, 'POST', {}, out)
})
await test('gentlest first and safe around pets', async () => {
  await no(409, visit('Rodenticide', { product: 'bait', petsafe: true }))
  await act(visit('Traps'))
  await no(400, visit('Rodenticide', { petsafe: true }))
  await no(400, visit('Rodenticide', { product: 'bait' }))
  await act(visit('Rodenticide', { product: 'Sealed bait box', petsafe: true, next: '2027-03-17' }))
  assert.equal((await see()).next, '2027-03-17')
})
await test('closed only when quiet and sealed', async () => {
  await no(409, { what: 'close' })
  time = new Date('2027-03-17T10:00:00')
  await act(visit('Proofing', { activity: 'None seen' }))
  await no(409, { what: 'close' })
  for (const g of (await see()).gaps) await act({ what: 'seal', gap: g.id })
  await no(409, { what: 'contract', weeks: 8 })
  await act({ what: 'paid' })
  await act({ what: 'close' })
  assert.equal((await see()).state, 'closed')
  token = (await ok('/api/public/cases', 'POST', body('Zed', { business: true }), out)).token
  C = (await ok('/api/desk')).cases.find((c) => c.name === 'Zed').id
  await act({ what: 'contract', weeks: 6 })
  assert.equal((await see()).next, '2027-04-28')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('treatment_log', {})).content[0].text; assert.ok(t.includes('Sealed bait box') && !t.includes('Ann')) })
await h.screens([['Product log', 'Sealed bait box'], ['Admin', 'API keys'], ['Cases', 'Zed Mews']], { start: '/?admin', publicPages: ['/?case=' + token] })
await h.done()
