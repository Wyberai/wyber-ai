import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, fee, advise } from './app.mjs'

// A Wednesday.
let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, S
const out = { cookie: '' }
const body = (name, extra) => ({ name, address: name + ' House', level: 'Homebuyer', value: 340000, built: 1960, phone: '1', email: 's@example.test', ...extra })
const act = (b) => ok(`/api/surveys/${S}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/surveys/${S}`, 'POST', b)
const see = () => ok('/api/public/survey/' + token, 'GET', null, out)

await test('fee from level, price and age', async () => {
  assert.deepEqual([fee('Basic', 200000, 2000), fee('Homebuyer', 340000, 1960), fee('Full', 600000, 1890), advise(1890)], [240, 470, 1060, 'Full'])
  const r = await ok('/api/public/surveys', 'POST', body('Ann'), out)
  token = r.token
  assert.deepEqual([r.fee, (await see()).ref], [47000, 'RS-501'])
})
await test('inspect before writing', async () => {
  sam = await h.staff()
  S = (await ok('/api/office')).surveys[0].id
  await refused(400, `/api/surveys/${S}`, 'POST', { what: 'book', date: '2027-03-13', time: '10:00' })
  await act({ what: 'book', date: '2027-03-12', time: '10:00' })
  await no({ what: 'finding', area: 'Roof', rating: 3, note: 'n' })
  time = new Date('2027-03-12T15:00:00')
  await act({ what: 'finding', area: 'Damp', rating: 2, note: 'Rising damp', cost: 120000 })
  await act({ what: 'finding', area: 'Roof', rating: 3, note: 'Slipped slates', cost: 300000 })
  const v = await see()
  assert.deepEqual([v.findings.length, v.summary], [0, ''])
  await no({ what: 'cancel' })
})
await test('phone first, paid, then released', async () => {
  await no({ what: 'release' })
  await act({ what: 'call', summary: 'Roof needs work before winter' })
  await no({ what: 'release' })
  assert.ok((await see()).summary.includes('Roof'))
  await act({ what: 'paid' })
  await act({ what: 'release' })
  const v = await see()
  assert.deepEqual([v.findings[0].area, v.repairs], ['Roof', 420000])
  await no({ what: 'finding', area: 'Roof', rating: 1, note: 'n' })
  token = (await ok('/api/public/surveys', 'POST', body('Zed'), out)).token
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('survey_fee', { price: 300000, built: 1890 })).content[0].text; assert.ok(t.includes('Full')) })
await h.screens([['Diary', 'No inspections booked'], ['Admin', 'API keys'], ['Surveys', 'Zed']], { start: '/?admin', publicPages: ['/?survey=' + token] })
await h.done()
