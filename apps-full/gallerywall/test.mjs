import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let artist, work, cert, atoken
const desk = () => ok('/api/gallery')
const reserve = (who, status) => { const body = { work, name: who, email: who + '@example.test' }; return status ? refused(status, '/api/public/reserve', 'POST', body, out) : ok('/api/public/reserve', 'POST', body, out) }

await test('an edition cannot be oversold', async () => {
  await ok('/api/artists', 'POST', { name: 'A', email: 'art@example.test', share: 60 })
  ;({ id: artist, token: atoken } = (await ok('/api/artists')).artists[0])
  await ok('/api/works', 'POST', { artist, title: 'T', medium: 'm', size: 's', year: 2027, edition: 2, price: 10000 })
  work = (await desk()).works[0].id
  assert.equal((await reserve('a')).number, 1)
  await reserve('a', 409)
  assert.equal((await reserve('b')).number, 2)
  await reserve('c', 409)
})
await test('a lapsed number goes back', async () => {
  const first = (await desk()).reserved.find((p) => p.number === 1)
  await ok(`/api/prints/${first.id}/release`, 'POST', {})
  assert.equal((await reserve('c')).number, 1)
  time = new Date('2027-03-10T09:00:00')
  assert.equal((await desk()).works[0].left, 2)
})
await test('a sale issues a certificate anyone can check', async () => {
  await reserve('d')
  cert = (await ok(`/api/prints/${(await desk()).reserved[0].id}/sold`, 'POST', {})).cert
  const c = await ok('/api/public/cert/' + cert.toLowerCase(), 'GET', null, out)
  assert.equal(c.number + '/' + c.edition, '1/2')
  assert.ok(!JSON.stringify(c).includes('example.test'))
  await refused(404, '/api/public/cert/GW-NOPE', 'GET', null, out)
})
await test('the artist is paid their share once', async () => {
  assert.equal((await ok(`/api/artists/${artist}/pay`, 'POST', { ref: 'BACS 1' })).amount, 6000)
  await refused(409, `/api/artists/${artist}/pay`, 'POST', { ref: 'again' })
  const v = await ok('/api/public/artist/' + atoken, 'GET', null, out)
  assert.equal(v.paid[0].amount, 6000)
  assert.ok(!JSON.stringify(v).includes('d@example'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('owed_to_artists', {})).content[0].text.includes(atoken)) })
await h.screens([['Artists', 'On the wall'], ['Settings', 'Webhooks'], ['Desk', cert]], { publicPages: ['/?wall', '/?cert=' + cert, '/?artist=' + atoken] })
await h.done()
