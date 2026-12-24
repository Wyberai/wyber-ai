import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let sam, token, D, A, B
const out = { cookie: '' }
const req = async (work, urgency, address) => (await ok('/api/public/jobs', 'POST', { work, urgency, address, name: 'N', phone: '1', email: 'n@example.test', problem: 'p' }, out)).token
const dispatch = () => ok('/api/dispatch')
const mine = () => ok('/api/public/job/' + token, 'GET', null, out)
const act = (jid, b, cookie) => ok(`/api/jobs/${jid}`, 'POST', b, cookie ? { cookie } : {})
const no = (jid, b) => refused(409, `/api/jobs/${jid}`, 'POST', b)
const win = (p, slot = D.slots[0]) => ({ what: 'window', plumber: p, date: '2027-03-11', slot })

await test('emergencies come first', async () => {
  await req('Boiler service', 'Planned', 'One')
  token = await req('Leak repair', 'Emergency', 'Two')
  sam = await h.staff()
  D = await dispatch()
  assert.deepEqual(D.jobs.map((j) => j.address), ['Two', 'One'])
  ;[A, B] = D.jobs.map((j) => j.id)
})
await test('windows do not clash and gas needs the right person', async () => {
  const [gas, other] = D.plumbers
  await no(B, win(other.id))
  await act(A, win(gas.id), sam)
  await no(B, win(gas.id))
  await act(B, win(gas.id, D.slots[1]), sam)
})
await test('price agreed before work', async () => {
  await no(A, { what: 'done' })
  await act(A, { what: 'price', price: 9000, detail: 'Replace valve' }, sam)
  await refused(409, '/api/public/job/' + token, 'POST', { what: 'agree', price: 1 }, out)
  await ok('/api/public/job/' + token, 'POST', { what: 'agree', price: 9000 }, out)
  await act(A, { what: 'price', price: 12000, detail: 'Valve and pipe' }, sam)
  await no(A, { what: 'done' })
  assert.equal((await mine()).agreed, 9000)
  await ok('/api/public/job/' + token, 'POST', { what: 'agree', price: 12000 }, out)
  await act(A, { what: 'done' }, sam)
  await act(A, { what: 'paid' }, sam)
  assert.equal((await dispatch()).takings, 12000)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('open_jobs', {})).content[0].text; assert.ok(t.includes('Boiler service') && !t.includes('@')) })
await h.screens([['Rounds', 'Plumber A'], ['Admin', 'Add a plumber'], ['Queue', 'Boiler service']], { start: '/?admin', publicPages: ['/?job=' + token] })
await h.done()
