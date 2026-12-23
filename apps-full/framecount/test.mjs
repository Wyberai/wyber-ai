import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let s, token, pin, frames
const data = 'data:image/png;base64,iVBORw0KGgo='
const get = () => ok('/api/shoots/' + s)
const post = (what, body) => ok(`/api/shoots/${s}/${what}`, 'POST', body ?? {})
const no = (status, what, body) => refused(status, `/api/shoots/${s}/${what}`, 'POST', body ?? {})
const g = (body, status) => (status ? refused(status, '/api/public/g/' + token, 'POST', { pin, ...body }, out) : ok('/api/public/g/' + token, 'POST', { pin, ...body }, out))

await test('only image previews, after the shoot', async () => {
  s = (await ok('/api/shoots', 'POST', { title: 'T', client: 'C', email: 'c@example.test', date: '2027-03-01', included: 1, extra: 500 })).id
  await no(409, 'frames', { name: 'a', data })
  await post('shot')
  await no(400, 'frames', { name: 'a', data: 'data:text/html;base64,PGI+' })
  await no(409, 'publish')
  await post('frames', { name: 'a.png', data }); await post('frames', { name: 'b.png', data }); await post('frames', { name: 'a.png', data })
  assert.equal((await get()).frames, 2)
})
await test('the gallery needs the PIN', async () => {
  ;({ token, pin } = await get())
  await g({ action: 'open' }, 404)
  await post('publish')
  await refused(403, '/api/public/g/' + token, 'POST', { pin: 'x', action: 'open' }, out)
  frames = (await g({ action: 'open' })).photos
})
await test('picks over the package are priced, then locked', async () => {
  await g({ action: 'send' }, 409)
  await g({ action: 'pick', frame: frames[0].id }); const r = await g({ action: 'pick', frame: frames[1].id })
  assert.equal(r.extraCost, 500)
  await g({ action: 'comment', frame: frames[0].id, comment: 'Crop tighter' })
  await no(409, 'deliver', { link: 'https://x.test' })
  await g({ action: 'send' })
  await g({ action: 'pick', frame: frames[0].id }, 409)
})
await test('delivery needs a secure link', async () => {
  await no(400, 'deliver', { link: 'http://x.test' })
  await post('deliver', { link: 'https://files.example.test/a.zip' })
  time = new Date('2027-09-01T09:00:00')
  assert.match((await g({ action: 'open' })).link, /a\.zip/)
})
await test('wrong PINs lock the gallery', async () => {
  for (let i = 0; i < 9; i++) await refused(403, '/api/public/g/' + token, 'POST', { pin: '0', action: 'open' }, out)
  await g({ action: 'open' }, 429)
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('shoots', {})).content[0].text; assert.ok(!t.includes(token) && !t.includes(pin)) })
await h.screens([['Settings', 'Webhooks'], ['Shoots', 'delivered']], { publicPages: ['/?g=' + token] })
await h.done()
