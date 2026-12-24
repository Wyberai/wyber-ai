import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

const h = await harness(build, { now: () => new Date('2027-03-10T09:00:00') })
const { test, ok, refused } = h
await h.owner()
let J, token
const PIC = 'data:image/png;base64,iVBORw0KGgo='
const one = () => ok('/api/jobs/' + J)
const snap = (shot, extra = {}) => ok(`/api/jobs/${J}/photos`, 'POST', { shot, data: PIC, ...extra })

await test('a job and its shot list', async () => {
  J = (await ok('/api/jobs', 'POST', { name: 'Roof', address: '1 Lane', shots: 'Before, After' })).id
  const j = await one()
  token = j.token
  assert.deepEqual([j.stage, j.missing], ['open', ['Before', 'After']])
})
await test('only pictures, only listed shots', async () => {
  await refused(400, `/api/jobs/${J}/photos`, 'POST', { shot: 'Before', data: 'data:text/html;base64,PGI+' })
  await refused(400, `/api/jobs/${J}/photos`, 'POST', { shot: 'Middle', data: PIC })
  await refused(413, `/api/jobs/${J}/photos`, 'POST', { shot: 'Before', data: 'data:image/png;base64,' + 'A'.repeat(700001) })
})
await test('filed only when complete, then locked', async () => {
  await snap('Before')
  await snap('Extra', { private: true, caption: 'Damp' })
  await refused(409, `/api/jobs/${J}/file`, 'POST', {})
  await refused(404, '/api/public/gallery/' + token, 'GET', null, { cookie: '' })
  await snap('After')
  await ok(`/api/jobs/${J}/file`, 'POST', {})
  await refused(409, `/api/jobs/${J}/photos`, 'POST', { shot: 'After', data: PIC })
  await refused(409, `/api/photos/${(await one()).photos[0].id}`, 'DELETE')
})
await test('the client gallery hides internal shots', async () => {
  const g = await ok('/api/public/gallery/' + token, 'GET', null, { cookie: '' })
  assert.deepEqual([g.photos.length, g.photos.some((p) => p.caption === 'Damp')], [2, false])
})
await test('only the owner reopens', async () => { const sam = await h.staff(); await refused(403, `/api/jobs/${J}/reopen`, 'POST', {}, { cookie: sam }); await ok(`/api/jobs/${J}/reopen`, 'POST', {}); assert.equal((await one()).stage, 'captured') })
await test('MCP', async () => { const mcp = await h.mcp(); await mcp('create_job', { name: 'Gutter', address: '2 Road' }); assert.ok((await mcp('open_jobs', {})).content[0].text.includes('Gutter')) })
await h.screens([['Me⚙', 'home screen'], ['Jobs', 'Gutter']], { publicPages: [] })
await h.done()
