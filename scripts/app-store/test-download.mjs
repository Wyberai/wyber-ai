// Writes the folder a buyer downloads, starts its server and uses it: first-run
// account, sign-in wall, records, API key, MCP.   node scripts/app-store/test-download.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(root, 'package.json'))
const work = join(tmpdir(), 'wyber-app-store-test')
rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
mkdirSync(work, { recursive: true })
await require('esbuild').build({ entryPoints: [join(root, 'src/lib/app-store/compose.ts')], bundle: true, platform: 'node', format: 'esm', outfile: join(work, 'compose.mjs'), logLevel: 'warning' })
const { APPS, downloadFiles, findApp } = await import(pathToFileURL(join(work, 'compose.mjs')))
const bundles = Object.fromEntries(['saas', 'webapp', 'mobile', 'website'].map((k) => [k, readFileSync(join(root, 'public/app-previews', `engine-${k}.js`), 'utf8')]))

const must = (ok, what) => { if (!ok) throw new Error(what) }
const only = process.argv.slice(2)

// Ask the system for a port nothing else on this machine is holding.
const freePort = () => new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })

async function check(app) {
  const port = await freePort()
  const dir = join(work, app.slug)
  for (const [path, content] of Object.entries(downloadFiles(app, bundles[app.kind]))) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  const child = spawn(process.execPath, ['server.mjs'], { cwd: dir, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  child.stderr.on('data', (d) => (log += d))
  try {
    await new Promise((ok, no) => { child.stdout.once('data', ok); child.once('exit', () => no(new Error('server stopped: ' + log.slice(-300)))); setTimeout(() => no(new Error('server did not start')), 15000) })
    const url = `http://127.0.0.1:${port}`
    const call = (path, opts = {}) => fetch(url + path, { redirect: 'manual', ...opts })
    const json = (path, method, body, headers) => call(path, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } })

    must((await call('/health')).ok, 'health')
    must((await call('/api/records')).status === (app.kind === 'webapp' ? 200 : 401), 'who can read records')
    must((await json('/api/records', 'POST', { title: 'x' })).status === 401, 'anyone can write records')
    const home = await (await call('/')).text()
    must(app.kind === 'website' ? home.includes('__SPEC__') : home.includes('Create the owner account'), 'first page')
    const shop = app.kind === 'webapp'
    const setup = await call('/setup', { method: 'POST', body: new URLSearchParams({ email: 'owner@example.test', password: 'a-long-test-pass' }) })
    must(setup.status === 303, 'setup')
    must((await call('/setup', { method: 'POST', body: new URLSearchParams({ email: 'x@example.test', password: 'a-long-test-pass' }) })).status === 403, 'second owner allowed')
    const cookie = setup.headers.get('set-cookie').split(';')[0]
    const me = { cookie }
    must((await (await call('/', { headers: me })).text()).includes(app.kind === 'website' ? '__SPEC__' : '__WYBER_SERVER__=true'), 'app after sign-in')
    if (shop) {
      const price = app.fields.find((f) => f.type === 'money')
      must((await json('/api/records', 'POST', { id: 'item1', title: 'Thing', ...(price ? { [price.key]: 7 } : {}) }, me)).status === 201, 'add item')
      must((await (await call('/')).text()).includes('__OWNER__=false'), 'customers cannot open the shop')
      must((await (await call('/api/records')).json()).length === 1, 'customers cannot see items')
      const order = await (await json('/api/orders', 'POST', { name: 'Pat', contact: 'pat@example.test', total: 0, lines: [{ id: 'item1', n: 2 }] })).json()
      must(order.total === (price ? 14 : 0), 'total not worked out on the server')
      must((await call('/api/orders')).status === 401, 'orders open to anyone')
      must((await (await call('/api/orders', { headers: me })).json()).length === 1, 'owner cannot see the order')
      must((await json('/api/orders/' + order.id, 'PATCH', { step: 1 }, me)).ok, 'move order')
      must((await (await call('/api/order-status?ids=' + order.id)).json())[0].step === 1, 'customer status')
      must((await call('/api/records/item1', { method: 'DELETE' })).status === 401, 'anyone can delete items')
      await call('/api/records/item1', { method: 'DELETE', headers: me })
    }

    must((await json('/api/records', 'POST', { title: 'First' }, me)).status === 201, 'create')
    const [row] = await (await call('/api/records', { headers: me })).json()
    must(row.title === 'First' && row.stage === app.stages[0], 'read back')
    must((await json('/api/records/' + row.id, 'PATCH', { stage: app.stages[1] }, me)).ok, 'update')
    must((await json('/api/records', 'POST', { title: 'x' }, { ...me, origin: 'http://elsewhere.test' })).status === 403, 'cross-site write allowed')
    const { key } = await (await json('/api/keys', 'POST', { label: 't' }, me)).json()
    const mcp = await (await json('/mcp', 'POST', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_records', arguments: {} } }, { authorization: 'Bearer ' + key })).json()
    must(mcp.result.content[0].text.includes('First'), 'mcp')
    must((await call('/api/records/' + row.id, { method: 'DELETE', headers: me })).ok, 'delete')
    if (app.kind === 'website') {
      must((await json('/api/enquiries', 'POST', { item: app.items[0], name: 'Pat', contact: 'pat@example.test' })).status === 201, 'enquiry')
      must((await (await call('/admin', { headers: me })).text()).includes('Pat'), 'admin list')
    }
  } finally {
    const gone = child.exitCode !== null || child.signalCode ? Promise.resolve() : new Promise((r) => child.once('exit', r))
    child.kill()
    await gone
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

const queue = (only.length ? only.map(findApp) : [...APPS])
const total = queue.length
const failed = []
await Promise.all(Array.from({ length: 6 }, async (_, i) => {
  while (queue.length) {
    const app = queue.shift()
    try { await check(app) } catch (e) { failed.push([app.slug, e.message]) }
  }
}))
writeFileSync(join(root, 'public/app-previews/download-results.json'), JSON.stringify(Object.fromEntries(failed)))
console.log(`download: ${total - failed.length} passed, ${failed.length} failed`)
for (const [s, m] of failed.slice(0, 15)) console.log(s, '|', m)
