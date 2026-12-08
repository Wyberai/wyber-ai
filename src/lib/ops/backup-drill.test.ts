// The restore drill against a stand-in database that behaves like Supabase's two addresses.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error a plain script module, no types
import { drill, tablesInRepo } from '../../../scripts/backup-drill-core.mjs'

const orders = Array.from({ length: 2300 }, (_, i) => ({ id: i + 1, note: `Order ${i + 1} — "quoted", ₹`, paid: i % 2 === 0, tags: ['a', 'b c'], meta: { n: i }, at: '2026-12-08T10:00:00+00:00' }))
const column = (format: string, pk = false) => ({ format, description: pk ? 'Note:\n<pk/>' : '' })
let hide = 0
let drop = 1
let server: http.Server
let base = ''
let folder = ''

beforeAll(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-'))
  server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://x')
    const send = (body: unknown, headers: Record<string, string> = {}) => { res.writeHead(200, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)) }
    if (req.headers.apikey !== 'service') { res.writeHead(401); return res.end('no') }
    if (drop > 0 && url.searchParams.has('offset')) { drop -= 1; return req.socket.destroy() }
    if (url.pathname === '/rest/v1/') return send({
      definitions: { orders: { properties: { id: column('bigint', true), note: column('text'), paid: column('boolean'), tags: column('text[]'), meta: column('jsonb'), at: column('timestamp with time zone') } }, a_view: { properties: { id: column('bigint') } } },
      paths: { '/orders': { get: {}, post: {} }, '/a_view': { get: {} } },
    })
    if (url.pathname === '/rest/v1/orders') {
      if (req.headers.prefer === 'count=exact') return send(orders.slice(0, 1), { 'content-range': `0-0/${orders.length}` })
      const offset = Number(url.searchParams.get('offset'))
      return send(orders.slice(0, orders.length - hide).slice(offset, offset + Number(url.searchParams.get('limit'))))
    }
    if (url.pathname === '/auth/v1/admin/users') return send({ users: [{ id: 'u1' }, { id: 'u2' }] })
    res.writeHead(404); res.end()
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterAll(() => { server.close(); fs.rmSync(folder, { recursive: true, force: true }) })

describe('the restore drill', () => {
  it('copies every row, loads the copy into a fresh database and names tables the code cannot rebuild', async () => {
    const sql = path.join(folder, 'schema.sql')
    fs.writeFileSync(sql, 'create table public.profiles (id uuid);')
    const r = await drill({ base, key: 'service', folder: path.join(folder, 'one'), sqlDirs: [sql] })
    expect(r.failed).toEqual([])
    expect(r.tables).toEqual([{ table: 'orders', live: 2300, copied: 2300, restored: 2300, problem: '' }])
    expect(r.users).toBe(2)
    expect(r.notInRepo).toEqual(['orders'])
    expect(tablesInRepo([sql]).has('profiles')).toBe(true)
  }, 120_000)
  it('fails when the copy comes up short', async () => {
    hide = 5
    const r = await drill({ base, key: 'service', folder: path.join(folder, 'two'), sqlDirs: [] })
    expect(r.failed[0].problem).toBe('rows are missing from the copy')
    hide = 0
  }, 120_000)
  it('stops at a wrong key', async () => {
    await expect(drill({ base, key: 'anon', folder: path.join(folder, 'three'), sqlDirs: [] })).rejects.toThrow(/401/)
  })
})
