import { planRestore, insertBatch } from './restore'
import type { Db } from './db'

// A stand-in for the site, for the journey tests: the same restore rules as the real routes, over one in-memory table,
// with switches for how it can go wrong. Not a test file itself.
type Row = Record<string, unknown>
export const T = 'wyber_journey_roundtrip'

/** A stand-in for the site: the same restore rules as the real routes, over one in-memory table, with switches for how it can go wrong. */
export function site(opts: { unguarded?: boolean; blocked?: number; zip?: 'ok' | 'html'; refuseRestore?: boolean } = {}) {
  let rows: Row[] = []
  const db: Db = {
    tables: async () => [T], count: async () => rows.length, page: async (_t, o, l) => rows.slice(o, o + l), foreignKeys: async () => [],
    insert: async (_t, add) => { for (const r of add) { if (rows.some(x => x.id === r.id)) throw new Error('duplicate key'); rows.push({ ...r }) } },
  }
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const fetchImpl = async (url: string, init: RequestInit = {}) => {
    const path = url.replace('https://site.test', '')
    const body = init.body ? JSON.parse(String(init.body)) : {}
    if (path.startsWith('/api/connectors/supabase/apply-schema')) {
      const q: string = body.sql
      if (/^delete from/i.test(q.trim())) rows = []
      const m = /values\s*([\s\S]*)$/i.exec(q)
      if (/^insert into/i.test(q.trim()) && m) rows = [...rows, ...[...m[1].matchAll(/\((\d+),\s*'([^']*)'\)/g)].map(x => ({ id: Number(x[1]), note: x[2] }))]
      return reply({ applied: true })
    }
    if (path.startsWith('/api/connectors/supabase/export-data')) {
      if (opts.blocked) return reply({ error: 'Connect your database with the Connect button first.' }, opts.blocked)
      if (!path.includes('table=')) return reply({ tables: [{ name: T, rows: rows.length }] })
      return reply({ rows: rows.slice(), next: 1000 })
    }
    if (path.startsWith('/api/connectors/supabase/restore-data')) {
      if (body.action === 'plan') return reply({ plan: await planRestore(db, body.tables) })
      if (opts.refuseRestore) return reply({ problem: 'The database refused these rows, so they were not added.' })
      if (opts.unguarded) { rows = [...rows.filter(r => !body.rows.some((n: Row) => n.id === r.id)), ...body.rows]; return reply({ added: body.rows.length }) }
      return reply(await insertBatch(db, body.table, body.rows, body.first === true))
    }
    if (path.startsWith('/api/export')) return new Response(opts.zip === 'html' ? '<html>nope</html>' : 'PK\u0003\u0004 ... WYBER_EXPORT.md ...', { status: 200 })
    return reply({ error: 'unknown' }, 404)
  }
  return { fetchImpl: fetchImpl as unknown as typeof fetch, rows: () => rows }
}

