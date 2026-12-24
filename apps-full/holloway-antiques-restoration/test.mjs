import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-10T09:00:00')
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
let sam, token, P
const out = { cookie: '' }
const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64')
const photo = { what: 'photo', type: 'image/png', data: png }
const send = async (piece) => (await ok('/api/public/pieces', 'POST', { name: 'N', piece, craft: 'Wood', story: 's', email: 'n@example.test' }, out)).token
const bench = async () => (await ok('/api/bench')).pieces
const act = (b) => ok(`/api/pieces/${P}`, 'POST', b, { cookie: sam })
const no = (b) => refused(409, `/api/pieces/${P}`, 'POST', b)
const say = (b) => ok('/api/public/piece/' + token, 'POST', b, out)
const est = { what: 'estimate', verdict: 'Worth doing', low: 8000, high: 12000, weeks: 4 }

await test('estimate only once there are photos, real images only', async () => {
  token = await send('Chair')
  sam = await h.staff()
  P = (await bench())[0].id
  await no(est)
  await refused(400, '/api/public/piece/' + token, 'POST', { ...photo, data: Buffer.from('<svg>').toString('base64') }, out)
  await refused(400, '/api/public/piece/' + token, 'POST', { ...photo, type: 'image/svg+xml' }, out)
  await say(photo)
  await act(est)
})
await test('nothing on the bench until they agree', async () => {
  await no({ what: 'received' })
  await say({ what: 'agree' })
  await no({ what: 'bench' })
  await act({ what: 'received' })
  await act({ what: 'bench' })
  await act({ ...photo, what: 'photo' })
})
await test('never over the estimate without asking', async () => {
  await no({ what: 'finish', final: 15000 })
  await act({ what: 'revise', high: 16000, verdict: 'Woodworm' })
  await no({ what: 'finish', final: 15000 })
  assert.equal((await say({ what: 'agree' })).state, 'queue')
  await act({ what: 'bench' })
  await act({ what: 'finish', final: 15000 })
  await act({ what: 'collected' })
  const v = await ok('/api/public/piece/' + token, 'GET', null, out)
  assert.deepEqual([v.state, v.photos.length, v.email], ['home', 2, undefined])
})
await test('advice to leave it alone', async () => {
  token = await send('Clock')
  P = (await bench())[0].id
  await act({ what: 'leave', verdict: 'The patina is the value.' })
  assert.equal((await ok('/api/public/piece/' + token, 'GET', null, out)).state, 'leave')
  await send('Table')
})
await test('MCP', async () => { const mcp = await h.mcp(); const t = (await mcp('bench_queue', {})).content[0].text; assert.ok(!t.includes('@')) })
await h.screens([['Admin', 'API keys'], ['Bench', 'Table']], { start: '/?admin', publicPages: ['/?piece=' + token] })
await h.done()
