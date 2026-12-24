import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, price } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const body = (child, extra) => ({ act: 'Magic show', ages: 'Juniors', date: '2027-04-10', time: '14:00', mins: 60, children: 20, child, venue: 'v', parent: 'p', adult: true, phone: '1', email: 'r@example.test', ...extra })
const see = () => ok('/api/public/party/' + token, 'GET', null, out)
const act = (b) => ok(`/api/parties/${P}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/parties/${P}`, 'POST', b)
const person = (name, check_until, extra) => ({ name, acts: ['Magic show'], check_until, insured_until: '2028-01-01', ...extra })

await test('price grows with time and a big group', async () => { assert.deepEqual([price(60, 20), price(120, 20), price(60, 40)], [14000, 22000, 19000]) })
await test('nobody without checks in date', async () => {
  await ok('/api/performers', 'POST', person('Lapsed Larry', '2027-04-01'))
  await refused(409, '/api/public/parties', 'POST', body('x'), out)
  await ok('/api/performers', 'POST', person('Good Gail', '2028-01-01'))
  token = (await ok('/api/public/parties', 'POST', body('Ann'), out)).token
  await refused(409, '/api/public/parties', 'POST', body('x', { time: '15:30' }), out)
  await refused(409, '/api/public/parties', 'POST', body('x', { act: 'Science bangs', ages: 'Toddlers' }), out)
  await refused(400, '/api/public/parties', 'POST', body('x', { adult: false, date: '2027-04-11' }), out)
})
await test('confirm names the entertainer', async () => {
  sam = await h.staff()
  await refused(403, '/api/performers', 'POST', person('n', '2028-01-01'), { cookie: sam })
  const d = await ok('/api/backstage')
  P = d.parties[0].id
  await no(409, { what: 'assign', performer: d.performers.find((x) => x.name === 'Lapsed Larry').id })
  assert.equal((await see()).performer, '')
  await act({ what: 'confirm' })
  const v = await see()
  assert.deepEqual([v.performer, v.arrive, v.end], ['Good Gail', '13:30', '15:00'])
  await act({ what: 'paid' })
  await no(409, { what: 'paid' })
})
await test('cancel only with a week to spare', async () => {
  time = new Date('2027-04-05T09:00:00')
  await refused(409, '/api/public/party/' + token, 'POST', { what: 'cancel' }, out)
  await ok('/api/public/party/' + token, 'POST', { what: 'notes', notes: 'Nut allergy' }, out)
  token = (await ok('/api/public/parties', 'POST', body('Zed', { date: '2027-05-01' }), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('acts_for_age', { ages: 'Toddlers' })).content[0].text; assert.ok(t.includes('Bubble party') && !t.includes('Science')) })
await h.screens([['Team', 'Good Gail'], ['Admin', 'API keys'], ['Parties', 'Zed']], { start: '/?admin', publicPages: ['/?party=' + token] })
await h.done()
