import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build, averages } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const as = { cookie: await h.staff() }
let p
const get = () => ok('/api/players/' + p)
const report = (o = {}, opts) => ok(`/api/players/${p}/reports`, 'POST', { match: 'M', date: '2027-02-28', technique: 8, pace: 6, reading: 7, attitude: 9, verdict: 'trial', words: 'Good', ...o }, opts)
const stage = (to, extra) => ok(`/api/players/${p}/stage`, 'POST', { stage: to, ...extra })
const cant = (status, to, opts) => refused(status, `/api/players/${p}/stage`, 'POST', { stage: to }, opts)

await test('scores are averaged per measure', async () => {
  assert.deepEqual(averages([{ technique: 8, pace: 6, reading: 7, attitude: 9 }, { technique: 7, pace: 6, reading: 7, attitude: 9 }]), { technique: 7.5, pace: 6, reading: 7, attitude: 9 })
  p = (await ok('/api/players', 'POST', { name: 'Kid', born: 2012, position: 'Wing' }, as)).id
  await refused(409, '/api/players', 'POST', { name: 'kid', born: 2012, position: 'x' })
  await refused(400, `/api/players/${p}/reports`, 'POST', { match: 'M', date: '2027-02-28', technique: 11, pace: 1, reading: 1, attitude: 1, verdict: 'trial', words: 'x' })
})
await test('a trial needs enough reports and, for a child, consent', async () => {
  await report()
  await cant(409, 'trial')
  await report({ technique: 6 }, as)
  await cant(403, 'trial', as)
  await cant(409, 'trial')
  await stage('trial', { consent: 'Mother, by email' })
  await stage('signed')
  assert.equal((await get()).overall, 7.3)
})
await test('erasing removes the reports too', async () => {
  await ok(`/api/players/${p}/erase`, 'POST', {})
  await refused(404, '/api/players/' + p)
  p = (await ok('/api/players', 'POST', { name: 'Adult', born: 2000, position: 'Keeper' })).id
  await report()
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.match((await mcp('shortlist', { position: 'keeper' })).content[0].text, /Adult/) })
await h.screens([['Settings', 'Webhooks'], ['Players', 'Adult']])
await h.done()
