import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let S, token, sam
const out = { cookie: '' }
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const ask = (address, leaking, photos = []) => ok('/api/public/jobs', 'POST', { service: S, name: 'Ada', email: 'ada@example.test', phone: '1', address, what: 'broken', leaking, photos }, out)
const board = async () => (await ok('/api/board')).jobs
const id = async (address) => (await board()).find((j) => j.address === address).id

await test('leaks jump the queue', async () => {
  S = (await ok('/api/public/firm', 'GET', null, out)).services[0].id
  await refused(400, '/api/public/jobs', 'POST', { service: S, name: 'a', email: 'a@example.test', phone: '1', address: 'x', what: 'y', photos: ['data:text/html;base64,aaaa'] }, out)
  token = (await ask('One', false, [PIC])).token
  time = new Date('2027-03-10T10:00:00')
  await ask('Two', true)
  assert.deepEqual((await board()).map((j) => j.address), ['Two', 'One'])
})
await test('survey, quote, accept', async () => {
  sam = await h.staff()
  const one = await id('One')
  await refused(400, `/api/jobs/${one}/survey`, 'POST', { date: '2027-03-01' }, { cookie: sam })
  await ok(`/api/jobs/${one}/survey`, 'POST', { date: '2027-03-12' }, { cookie: sam })
  await refused(403, `/api/jobs/${one}/quote`, 'POST', { lines: [{ what: 'x', amount: 1 }] }, { cookie: sam })
  await refused(409, `/api/public/job/${token}/answer`, 'POST', { accept: true }, out)
  await ok(`/api/jobs/${one}/quote`, 'POST', { lines: [{ what: 'Tiles', amount: 8000 }, { what: 'Ladder', amount: 4000 }], note: 'n' })
  let v = await ok('/api/public/job/' + token, 'GET', null, out)
  assert.deepEqual([v.total, v.expires, v.stage, v.photos.length, 'email' in v], [12000, '2027-04-09', 'quoted', 1, false])
  time = new Date('2027-05-01T09:00:00')
  await refused(409, `/api/public/job/${token}/answer`, 'POST', { accept: true }, out)
  await ok(`/api/jobs/${one}/quote`, 'POST', { lines: [{ what: 'Tiles', amount: 13000 }] })
  v = await ok(`/api/public/job/${token}/answer`, 'POST', { accept: true }, out)
  assert.equal(v.stage, 'accepted')
  await refused(409, `/api/jobs/${one}/quote`, 'POST', { lines: [{ what: 'x', amount: 1 }] })
})
await test('no finishing without an after photo', async () => {
  const one = await id('One')
  await refused(409, `/api/jobs/${one}`, 'POST', { what: 'done' })
  await ok(`/api/jobs/${one}`, 'POST', { what: 'schedule', date: '2027-05-04' }, { cookie: sam })
  await refused(409, `/api/jobs/${one}`, 'POST', { what: 'done' })
  await ok(`/api/jobs/${one}`, 'POST', { what: 'photo', kind: 'after', photo: PIC }, { cookie: sam })
  await ok(`/api/jobs/${one}`, 'POST', { what: 'done' }, { cookie: sam })
  assert.equal((await ok('/api/public/job/' + token, 'GET', null, out)).stage, 'done')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('roofing_pipeline', {})).content[0].text; assert.ok(t.includes('Two') && !t.includes('@')) })
await h.screens([['Finished', 'Finished'], ['Services', 'Full re-slate'], ['Admin', 'API keys'], ['Jobs', 'Two']], { start: '/?admin', publicPages: ['/?job=' + token] })
await h.done()
