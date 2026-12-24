import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, F
const out = { cookie: '' }
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const body = (name) => ({ name, address: name + ' Lane', job: 'Roof inspection', look: 'ridge', phone: '1', email: 'd@example.test' })
const act = (b) => ok(`/api/flights/${F}`, 'POST', b, { cookie: sam })
const no = (status, b) => refused(status, `/api/flights/${F}`, 'POST', b)
const see = () => ok('/api/public/flight/' + token, 'GET', null, out)

await test('airspace before a date', async () => {
  token = (await ok('/api/public/flights', 'POST', body('Ann'), out)).token
  sam = await h.staff()
  F = (await ok('/api/hangar')).flights[0].id
  await no(409, { what: 'schedule', date: '2027-03-12' })
  await act({ what: 'airspace', airspace: 'Permission needed' })
  await no(409, { what: 'schedule', date: '2027-03-12' })
  await act({ what: 'airspace', airspace: 'Permission needed', permission: 'AF-22' })
  await act({ what: 'schedule', date: '2027-03-12' })
})
await test('not in high wind, not before the day', async () => {
  await no(409, { what: 'fly', wind: 8, minutes: 12, people: true })
  time = new Date('2027-03-12T11:00:00')
  await no(409, { what: 'fly', wind: 27, minutes: 12, people: true })
  await no(400, { what: 'fly', wind: 8, minutes: 12 })
  await act({ what: 'fly', wind: 8, minutes: 12, people: true })
})
await test('labelled pictures, hidden until delivered', async () => {
  await no(409, { what: 'deliver', summary: 's' })
  await no(400, { what: 'shot', label: 'x', image: 'data:text/html;base64,PGI+' })
  await no(400, { what: 'shot', label: 'x', image: PIC, x: 140, y: 10 })
  await no(400, { what: 'shot', label: 'x', image: 'data:image/jpeg;base64,' + 'A'.repeat(190000) })
  await act({ what: 'shot', label: 'North ridge', image: PIC, finding: 'Two tiles lifted', x: 40, y: 55 })
  assert.equal((await see()).shots.length, 0)
  await act({ what: 'deliver', summary: 'Two tiles to refix' })
  const v = await see()
  assert.deepEqual([v.shots[0].label, v.shots[0].x, v.wind], ['North ridge', 40, 8])
  await no(409, { what: 'cancel' })
})
await test('closed airspace grounds the job', async () => {
  token = (await ok('/api/public/flights', 'POST', body('Zed'), out)).token
  F = (await ok('/api/hangar')).flights.find((f) => f.name === 'Zed').id
  await act({ what: 'airspace', airspace: 'No flying' })
  assert.equal((await see()).state, 'grounded')
  await no(409, { what: 'schedule', date: '2027-03-20' })
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('flight_log', {})).content[0].text; assert.ok(t.includes('ND-901') && !t.includes('Ann')) })
await h.screens([['Flight log', '8 mph'], ['Admin', 'API keys'], ['Flights', 'Zed Lane']], { start: '/?admin', publicPages: ['/?flight=' + token] })
await h.done()
