import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-01T09:00:00') })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let sid, token
const starter = () => ok('/api/starters/' + sid)
const step = async (title) => (await starter()).steps.find((s) => s.title === title)
const set = async (title, state) => ok('/api/steps/' + (await step(title)).id, 'POST', { state })

await test('steps are dated from the start date', async () => {
  sid = (await ok('/api/starters', 'POST', { name: 'Neu Person', email: 'n@example.test', role: 'R', start: '2027-03-15', planId: 'p1' })).id
  assert.equal((await step('Order laptop')).due, '2027-03-05')
  token = (await starter()).token
})
await test('dependent steps wait, and reopen together', async () => {
  await refused(409, '/api/steps/' + (await step('Set up email and accounts')).id, 'POST', { state: 'complete' })
  await set('Order laptop', 'complete'); await set('Set up email and accounts', 'complete'); await set('Security training', 'complete')
  await set('Order laptop', 'to do')
  assert.equal((await step('Set up email and accounts')).state, 'blocked')
  assert.equal((await step('Security training')).state, 'blocked')
})
await test('moving the start date moves unfinished steps only', async () => {
  await set('Order laptop', 'complete')
  await ok(`/api/starters/${sid}/start`, 'POST', { date: '2027-03-22' })
  assert.equal((await step('Order laptop')).due, '2027-03-05')
  assert.equal((await step('Welcome meeting')).due, '2027-03-22')
})
await test('the new person sees and ticks only their own', async () => {
  const me = await ok('/api/public/me/' + token, 'GET', null, out)
  assert.equal(me.steps.length, 3)
  await refused(404, '/api/public/me/' + token, 'POST', { step: (await step('Welcome meeting')).id, done: true }, out)
  const after = await ok('/api/public/me/' + token, 'POST', { step: me.steps.find((s) => s.title === 'Read the handbook').id, done: true }, out)
  assert.equal(after.done, 2)
})
await test('staff work the steps but do not add people', async () => { const as = { cookie: await h.staff() }; assert.ok((await ok('/api/work', 'GET', null, as)).length); await refused(403, '/api/starters', 'POST', {}, as) })
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('starters', {})).content[0].text.includes(token)) })
await h.screens([['To do', 'Welcome meeting'], ['Checklists', 'Office starter'], ['Settings', 'Webhooks'], ['Starters', 'Neu Person']], { publicPages: ['/?me=' + token] })
await h.done()
