import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T00:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let api_, inc, sub
const status = () => ok('/api/public/status', 'GET', null, out)
const upd = (body, st) => (st ? refused(st, `/api/incidents/${inc}/update`, 'POST', body) : ok(`/api/incidents/${inc}/update`, 'POST', body))

await test('subscribers only get updates after confirming', async () => {
  await ok('/api/public/subscribe', 'POST', { email: 's@example.test' }, out)
  await ok('/api/public/subscribe', 'POST', { email: 't@example.test' }, out)
  sub = (await ok('/api/outbox')).find((m) => m.recipient === 's@example.test').body.match(/confirm=([\w-]+)/)[1]
  await ok('/api/public/confirm/' + sub, 'POST', {}, out)
  api_ = (await status()).components.find((c) => c.name === 'API').id
  time = new Date('2027-03-10T00:00:00')
  inc = (await ok('/api/incidents', 'POST', { title: 'Down', impact: 'major outage', components: [api_], body: 'Failing' })).id
  const mail = (await ok('/api/outbox')).filter((m) => m.subject.includes('Down'))
  assert.deepEqual(mail.map((m) => m.recipient), ['s@example.test'])
})
await test('the public page shows the outage and hides staff names', async () => {
  const s = await status()
  assert.equal(s.overall, 'major outage')
  assert.equal(s.active[0].updates[0].who, undefined)
})
await test('resolving needs a cause and closes for good', async () => {
  time = new Date('2027-03-10T02:24:00')
  await upd({ state: 'resolved', body: 'Fixed' }, 400)
  await upd({ state: 'identified' }, 400)
  await upd({ state: 'resolved', body: 'Fixed', cause: 'Disk full' })
  await upd({ state: 'monitoring', body: 'x' }, 409)
})
await test('uptime is worked out from outage time since tracking began', async () => {
  time = new Date('2027-03-11T00:00:00')
  const s = await status()
  const c = s.components.find((x) => x.name === 'API')
  assert.equal(c.uptime, 99)
  assert.equal(c.days.filter((d) => d.worst === 'major outage').length, 1)
  assert.equal(c.days[0].worst, 'none')
  assert.equal(s.overall, 'operational')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('status', {})).content[0].text.includes(sub)) })
await h.screens([['Settings', 'Webhooks'], ['Incidents', 'Website']], { publicPages: ['/?status', '/?unsubscribe=' + sub] })
await h.done()
