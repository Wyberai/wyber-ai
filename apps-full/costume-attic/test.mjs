import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T10:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let look, token
const rail = () => ok('/api/rail')
const view = (t) => ok('/api/public/hire/' + t, 'GET', null, out)
const book = (collect, back, status) => { const body = { look, collect, back, name: 'N', email: 'n@example.test', measures: 'm' }; return status ? refused(status, '/api/public/book', 'POST', body, out) : ok('/api/public/book', 'POST', body, out) }

await test('cleaning days keep hires apart', async () => {
  await ok('/api/looks', 'POST', { name: 'L', era: 'e', size: 'M', fee: 2000, deposit: 5000, about: 'a' })
  look = (await rail()).looks[0].id
  for (const [name, replace_cost] of [['Hat', 1500], ['Coat', 4000]]) await ok(`/api/looks/${look}/pieces`, 'POST', { name, replace_cost })
  token = (await book('2027-03-02', '2027-03-03')).token
  await book('2027-03-05', '2027-03-06', 409)
  await book('2027-03-06', '2027-03-07')
  await book('2027-04-01', '2027-04-20', 400)
})
await test('missing pieces and lateness come out of the deposit', async () => {
  const hire = (await rail()).hires[0]
  time = new Date('2027-03-02T10:00:00')
  await ok(`/api/hires/${hire.id}/out`, 'POST', {})
  time = new Date('2027-03-05T10:00:00')
  assert.equal((await rail()).hires[0].overdue, true)
  const coat = (await rail()).looks[0].pieces.find((p) => p.name === 'Coat').id
  await ok(`/api/hires/${hire.id}/back`, 'POST', { pieces: [coat] })
  const v = await view(token)
  assert.equal(v.withheld, 1500 + 2 * 500)
  assert.ok(v.notes.includes('Hat'))
  assert.equal((await rail()).looks[0].stage, 'cleaning')
})
await test('not lent again until clean and complete', async () => {
  const next = (await rail()).hires.find((x) => x.state === 'booked')
  await refused(409, `/api/hires/${next.id}/out`, 'POST', {})
  await ok(`/api/hires/${next.id === '' ? '' : (await rail()).hires.find((x) => x.state === 'cleaning').id}/clean`, 'POST', {})
  assert.equal((await rail()).looks[0].stage, 'incomplete')
  await book('2027-05-01', '2027-05-02', 409)
  await ok(`/api/pieces/${(await rail()).looks[0].pieces.find((p) => p.name === 'Hat').id}/state`, 'POST', { state: 'here' })
  await ok(`/api/hires/${next.id}/out`, 'POST', {})
})
await test('the public rail names no customers', async () => { assert.ok(!JSON.stringify(await ok('/api/public/looks', 'GET', null, out)).includes('example.test')) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('attention', {})).content[0].text.includes(token)) })
await h.screens([['Rail', 'Add piece'], ['Settings', 'Webhooks'], ['Desk', 'CA201']], { publicPages: ['/?looks', '/?hire=' + token] })
await h.done()
