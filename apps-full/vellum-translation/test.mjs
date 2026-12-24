import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, words, quote, dueOn } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, D, L
const out = { cookie: '' }
const body = (title, extra) => ({ name: 'Cam', email: 'c@example.test', title, service: 'Certified', src: 'French', dst: 'English', body: "Acte de naissance. L'enfant est né.", ...extra })
const see = () => ok('/api/public/doc/' + token, 'GET', null, out)
const say = (b) => ok('/api/public/doc/' + token, 'POST', b, out)
const act = (b) => ok(`/api/docs/${D}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/docs/${D}`, 'POST', b)

await test('words, price and working days', async () => {
  assert.equal(words("Acte de naissance. L'enfant est né."), 6)
  assert.deepEqual([quote('Certified', 100), quote('Certified', 1000)], [3500, 16000])
  assert.equal(dueOn('2027-03-12', 100, true), '2027-03-16')
  await refused(400, '/api/public/price', 'POST', body('x', { dst: 'French' }), out)
  token = (await ok('/api/public/docs', 'POST', body('Certificate'), out)).token
  assert.equal((await see()).ref, 'VT-701')
})
await test('mother tongue only, a separate second reader', async () => {
  sam = await h.staff()
  for (const [name, tongue, from] of [['Harriet', 'English', ['French']], ['Tom', 'English', ['Spanish']], ['Luc', 'French', ['English']]]) await ok('/api/linguists', 'POST', { name, tongue, from }, { cookie: sam })
  const d = await ok('/api/desk')
  D = d.docs[0].id; L = Object.fromEntries(d.linguists.map((l) => [l.name, l.id]))
  await no({ what: 'assign', translator: L.Harriet, reader: L.Tom })
  await say({ what: 'accept' })
  await no({ what: 'assign', translator: L.Luc, reader: L.Tom })
  await no({ what: 'assign', translator: L.Harriet, reader: L.Harriet })
  await act({ what: 'assign', translator: L.Harriet, reader: L.Tom })
})
await test('checked and paid before the client sees it', async () => {
  await act({ what: 'translate', work: 'Birth record. The child was born.' })
  await no({ what: 'deliver' })
  await act({ what: 'read', pass: false, note: 'Use certificate' })
  await act({ what: 'translate', work: 'Birth certificate. The child was born.' })
  await act({ what: 'read', pass: true })
  assert.equal((await see()).translation, null)
  await no({ what: 'deliver' })
  await act({ what: 'paid' })
  await act({ what: 'deliver' })
  const v = await see()
  assert.ok(v.translation.startsWith('Birth certificate') && v.translator === 'Harriet')
})
await test('a query goes back round', async () => {
  await say({ what: 'query', note: 'Spell the town as on the passport' })
  assert.equal((await see()).translation, null)
  await act({ what: 'translate', work: 'Fixed.' })
  await act({ what: 'read', pass: true })
  await act({ what: 'deliver' })
  await say({ what: 'approve' })
  await refused(409, '/api/public/doc/' + token, 'POST', { what: 'query', note: 'n' }, out)
  token = (await ok('/api/public/docs', 'POST', body('Zed diploma'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('translation_price', { service: 'Business', words: 1000 })).content[0].text; assert.ok(t.includes('12000') && !t.includes('Cam')) })
await h.screens([['Translators', 'Harriet'], ['Admin', 'API keys'], ['Documents', 'Zed diploma']], { start: '/?admin', publicPages: ['/?doc=' + token] })
await h.done()
