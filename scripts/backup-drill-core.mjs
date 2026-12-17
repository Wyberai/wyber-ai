// Copy every table out of Supabase, load the copy into a throwaway Postgres, and check nothing is missing.
// It only ever reads from the live project.
import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const PAGE = 1000
const ident = name => `"${String(name).replace(/"/g, '""')}"`
const KNOWN = /^(uuid|text|integer|bigint|smallint|boolean|jsonb|json|numeric|real|double precision|date|timestamp with time zone|timestamp without time zone|time without time zone|bytea)(\[\])?$/

async function get(url, key, extra = {}) {
  // These are all reads, so a dropped connection (common after a long pause while a big table loads) is simply asked again.
  let res
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}`, ...extra }, signal: AbortSignal.timeout(60_000) })
      break
    } catch (e) {
      if (attempt >= 4) throw e
      await new Promise(r => setTimeout(r, 300 * attempt))
    }
  }
  if (!res.ok) throw new Error(`${new URL(url).pathname} answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return res
}

/** Every real table (views cannot be written to, so they are left out), with its columns and key. */
export async function listTables(base, key) {
  const api = await (await get(`${base}/rest/v1/`, key)).json()
  return Object.entries(api.definitions ?? {})
    .filter(([name]) => api.paths?.[`/${name}`]?.post)
    .map(([name, d]) => ({
      name,
      columns: Object.entries(d.properties ?? {}).map(([column, p]) => ({ name: column, type: KNOWN.test(p.format ?? '') ? p.format : (p.type === 'object' ? 'jsonb' : 'text') })),
      key: Object.entries(d.properties ?? {}).filter(([, p]) => /<pk\/>/.test(p.description ?? '')).map(([column]) => column),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

async function countLive(base, key, table) {
  const res = await get(`${base}/rest/v1/${encodeURIComponent(table)}?select=*`, key, { Prefer: 'count=exact', Range: '0-0' })
  return Number((res.headers.get('content-range') ?? '').split('/')[1])
}

/** One table to one file, a row a line, in key order so that pages do not overlap. */
async function copyTable(base, key, table, file) {
  const order = table.key.length ? `&order=${table.key.map(encodeURIComponent).join(',')}` : ''
  const out = fs.openSync(file, 'w')
  let rows = 0
  try {
    for (let offset = 0; ; offset += PAGE) {
      const page = await (await get(`${base}/rest/v1/${encodeURIComponent(table.name)}?select=*&limit=${PAGE}&offset=${offset}${order}`, key)).json()
      for (const row of page) fs.writeSync(out, JSON.stringify(row) + '\n')
      rows += page.length
      if (page.length < PAGE) return rows
    }
  } finally { fs.closeSync(out) }
}

async function copyUsers(base, key, file) {
  const out = fs.openSync(file, 'w')
  let users = 0
  try {
    for (let page = 1; page <= 500; page++) {
      const got = (await (await get(`${base}/auth/v1/admin/users?page=${page}&per_page=${PAGE}`, key)).json()).users ?? []
      for (const u of got) fs.writeSync(out, JSON.stringify(u) + '\n')
      users += got.length
      if (got.length < PAGE) break
    }
  } finally { fs.closeSync(out) }
  return users
}

/** Table names that the repository's own SQL files would create. */
export function tablesInRepo(sqlDirs) {
  const names = new Set()
  const read = file => { for (const m of fs.readFileSync(file, 'utf8').matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) names.add(m[1].toLowerCase()) }
  for (const at of sqlDirs) {
    if (!fs.existsSync(at)) continue
    if (fs.statSync(at).isDirectory()) for (const f of fs.readdirSync(at)) { if (f.endsWith('.sql')) read(path.join(at, f)) }
    else read(at)
  }
  return names
}

export async function drill({ base, key, folder, sqlDirs, log = () => {} }) {
  fs.mkdirSync(folder, { recursive: true })
  const tables = await listTables(base, key)
  if (!tables.length) throw new Error('No tables were listed. Is this the service key?')
  const results = []
  const db = new PGlite()
  try {
    for (const table of tables) {
      const file = path.join(folder, `${table.name.replace(/[^a-z0-9_]/gi, '_')}.jsonl`)
      const row = { table: table.name, live: 0, copied: 0, restored: 0, problem: '' }
      try {
        row.live = await countLive(base, key, table.name)
        row.copied = await copyTable(base, key, table, file)
        await db.exec(`create table ${ident(table.name)} (${table.columns.map(c => `${ident(c.name)} ${c.type}`).join(', ')})`)
        const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
        for (let i = 0; i < lines.length; i += 500) {
          await db.query(`insert into ${ident(table.name)} select * from jsonb_populate_recordset(null::${ident(table.name)}, $1::jsonb)`, [`[${lines.slice(i, i + 500).join(',')}]`])
        }
        row.restored = Number((await db.query(`select count(*)::int as n from ${ident(table.name)}`)).rows[0].n)
        // Rows can arrive while copying, so more than the first count is fine and fewer is not.
        if (row.restored !== row.copied) row.problem = 'did not all load'
        else if (row.copied < row.live) row.problem = 'rows are missing from the copy'
      } catch (e) {
        row.problem = e instanceof Error ? e.message.slice(0, 160) : String(e)
      }
      results.push(row)
      log(`${row.problem ? 'FAIL' : 'ok  '} ${row.table}: ${row.restored}/${row.live}${row.problem ? `  (${row.problem})` : ''}`)
    }
    const users = await copyUsers(base, key, path.join(folder, 'auth_users.jsonl'))
    const inRepo = tablesInRepo(sqlDirs)
    return { tables: results, users, notInRepo: tables.map(t => t.name).filter(n => !inRepo.has(n.toLowerCase())), failed: results.filter(r => r.problem) }
  } finally { await db.close() }
}
