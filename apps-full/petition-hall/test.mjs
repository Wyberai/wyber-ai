import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let c, slug
const get = () => ok('/api/campaigns/' + c)
const move = (to, extra, status) => (status ? refused(status, `/api/campaigns/${c}/move`, 'POST', { to, ...extra }) : ok(`/api/campaigns/${c}/move`, 'POST', { to, ...extra }))
const sign = (address, o = {}, status) => { const body = { name: 'N', email: address, area: 'A', consent: true, updates: true, ...o }; return status ? refused(status, '/api/public/campaigns/' + slug, 'POST', body, out) : ok('/api/public/campaigns/' + slug, 'POST', body, out) }
const tokenFor = async (a, kind = 'confirm') => (await ok('/api/outbox')).find((m) => m.recipient === a && m.body.includes(kind)).body.match(new RegExp(kind + '=([\\w-]+)'))[1]
const confirmSig = async (a, status) => { const t = await tokenFor(a); return status ? refused(status, '/api/public/confirm/' + t, 'POST', {}, out) : ok('/api/public/confirm/' + t, 'POST', {}, out) }

await test('drafts are private and wording locks when opened', async () => {
  ;({ id: c, slug } = await ok('/api/campaigns', 'POST', { title: 'Save the Library!', ask: 'Keep it open', to_whom: 'Council', goal: 10, closes: '2027-04-01' }))
  assert.equal(slug, 'save-the-library')
  await refused(404, '/api/public/campaigns/' + slug, 'GET', null, out)
  await move('open')
  await refused(409, `/api/campaigns/${c}/edit`, 'POST', { title: 'Other', ask: 'x' })
})
await test('a signature counts only once it is confirmed', async () => {
  await sign('a@example.test', { consent: false }, 400)
  await sign('a@example.test'); await sign('A@Example.test'); await sign('b@example.test', { updates: false })
  assert.equal((await get()).signatures, 0)
  await confirmSig('a@example.test'); await confirmSig('a@example.test')
  assert.equal((await get()).signatures, 1)
})
await test('private names and emails never reach the public page or handover list', async () => {
  const page = await ok('/api/public/campaigns/' + slug, 'GET', null, out)
  assert.equal(page.names.length, 0)
  assert.ok(!JSON.stringify(await ok(`/api/campaigns/${c}/list`)).includes('@'))
})
await test('updates go only to confirmed signers who asked, who can leave', async () => {
  await confirmSig('b@example.test')
  assert.equal((await ok(`/api/campaigns/${c}/news`, 'POST', { body: 'Meeting Tuesday' })).sent, 1)
  await ok('/api/public/remove/' + (await tokenFor('a@example.test', 'remove')), 'POST', {}, out)
  assert.equal((await get()).signatures, 1)
})
await test('delivery closes signing, then the response is published', async () => {
  await move('answered', { response: 'x' }, 409)
  await move('delivered')
  await sign('z@example.test', {}, 409)
  await move('answered', { response: 'Approved' })
  assert.equal((await ok('/api/public/campaigns/' + slug, 'GET', null, out)).response, 'Approved')
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('campaigns', {})).content[0].text.includes('example.test')) })
await h.screens([['Settings', 'Webhooks'], ['Campaigns', 'Library']], { publicPages: ['/?campaigns', '/?campaign=' + slug] })
await h.done()
