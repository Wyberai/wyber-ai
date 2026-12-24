import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, J
const out = { cookie: '' }
const ask = async (address, work) => (await ok('/api/public/jobs', 'POST', { name: 'N', address, work, about: 'a', phone: '1', email: 'n@example.test' }, out)).token
const yard = async () => (await ok('/api/yard')).jobs
const act = (b, id_ = J) => ok(`/api/jobs/${id_}`, 'POST', b, { cookie: sam })
const no = (b, id_ = J) => refused(409, `/api/jobs/${id_}`, 'POST', b)
const mine = (t = token) => ok('/api/public/job/' + t, 'GET', null, out)
const say = (what) => ok('/api/public/job/' + token, 'POST', { what }, out)
const book = { what: 'book', date: '2027-03-20', crew: 'North van' }

await test('a protected tree waits for its permit', async () => {
  token = await ask('One', 'Crown reduction')
  sam = await h.staff()
  J = (await yard())[0].id
  await no({ what: 'quote', scope: 's', price: 1000 })
  await act({ what: 'survey', date: '2027-03-12' })
  await act({ what: 'quote', scope: 's', price: 50000, protected: true })
  await no(book)
  await say('accept')
  await no(book)
  await act({ what: 'permit', permit: 'applied', permitref: 'T/1' })
  await no(book)
  await act({ what: 'permit', permit: 'granted', permitref: 'T/1' })
  await act(book)
})
await test('no saw until the nest check', async () => {
  await no({ what: 'done', report: 'r' })
  await no({ what: 'nests', nests: 'clear' })
  time = new Date('2027-03-20T08:00:00')
  await act({ what: 'nests', nests: 'found' })
  assert.equal((await mine()).state, 'accepted')
  await act(book)
  await no({ what: 'done', report: 'r' })
  await act({ what: 'nests', nests: 'clear' })
  await act({ what: 'done', report: 'Chipped and swept' })
  await act({ what: 'paid' })
  await no({ what: 'paid' })
})
await test('storm work jumps the queue, quotes lapse, one job per van', async () => {
  const late = await ask('Two', 'Hedge reduction')
  await ask('Storm', 'Storm call out')
  const list = await yard()
  assert.equal(list[0].address, 'Storm')
  await act({ what: 'quote', scope: 's', price: 1000, protected: true }, list[0].id)
  assert.equal((await yard())[0].permit, 'exempt')
  const two = list.find((j) => j.address === 'Two').id
  await act({ what: 'survey', date: '2027-03-21' }, two)
  await act({ what: 'quote', scope: 's', price: 1000 }, two)
  time = new Date('2027-04-25T08:00:00')
  await refused(409, '/api/public/job/' + late, 'POST', { what: 'accept' }, out)
  token = late
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('climbing_diary', {})).content[0].text; assert.ok(!t.includes('@')) })
await h.screens([['Diary', 'Diary'], ['Admin', 'API keys'], ['Jobs', 'Storm']], { start: '/?admin', publicPages: ['/?job=' + token] })
await h.done()
