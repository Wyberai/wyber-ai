import { describe, it, expect } from 'vitest'
import { runExitReturn } from '../../../scripts/journey-exit-return.mjs'
import { planRestore, insertBatch } from './restore'
import type { Db } from './db'

type Row = Record<string, unknown>
const T = 'wyber_journey_roundtrip'

/** A stand-in for the site: the same restore rules as the real routes, over one in-memory table, with switches for how it can go wrong. */
function site(opts: { unguarded?: boolean; blocked?: number; zip?: 'ok' | 'html' } = {}) {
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
      if (opts.unguarded) { rows = [...rows.filter(r => !body.rows.some((n: Row) => n.id === r.id)), ...body.rows]; return reply({ added: body.rows.length }) }
      return reply(await insertBatch(db, body.table, body.rows, body.first === true))
    }
    if (path.startsWith('/api/export')) return new Response(opts.zip === 'html' ? '<html>nope</html>' : 'PK\u0003\u0004 ... WYBER_EXPORT.md ...', { status: 200 })
    return reply({ error: 'unknown' }, 404)
  }
  return { fetchImpl: fetchImpl as unknown as typeof fetch, rows: () => rows }
}

const run = (s: ReturnType<typeof site>) => runExitReturn({ base: 'https://site.test', cookie: 'c=1', projectId: 'p1', fetchImpl: s.fetchImpl })

describe('journey 5, exit and return', () => {
  it('passes against a site that behaves, and leaves the scratch table empty', async () => {
    const s = site()
    const out = await run(s)
    expect(out.status).toBe('PASS')
    expect(out.note).toMatch(/restored records match/)
    expect(s.rows()).toEqual([])
  })
  it('fails when a second restore overwrites what was there', async () => {
    const out = await run(site({ unguarded: true }))
    expect(out.status).toBe('FAIL')
    expect(out.note).toMatch(/safe:/)
  })
  it('fails when the app download is not a ZIP', async () => {
    const out = await run(site({ zip: 'html' }))
    expect(out.status).toBe('FAIL')
    expect(out.note).toMatch(/not a ZIP/)
  })
  it('says it was not run, rather than passing, when the test project is not connected', async () => {
    const out = await run(site({ blocked: 409 }))
    expect(out.status).toBe('SKIP')
    expect(out.note).toMatch(/Connect button/)
  })
})
