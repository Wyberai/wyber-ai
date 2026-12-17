import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { NEEDED_TABLES, missingTablesSql } from './needed-tables'
import { missingTables } from './missing-tables'

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))

describe('tables the live database must have', () => {
  it('lists every table that a script creates and the code reads', () => {
    const made = new Set(walk('supabase/migrations').flatMap(f => [...readFileSync(f, 'utf8').matchAll(/^\s*create table (?:if not exists )?(?:public\.)?"?([a-z_0-9]+)/gim)].map(m => m[1].toLowerCase())))
    const read = new Set(walk('src').filter(f => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)).flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\.from\(\s*'([a-z_0-9]+)'\s*\)/g)].map(m => m[1])))
    expect([...NEEDED_TABLES]).toEqual([...made].filter(t => read.has(t)).sort())
    expect(missingTablesSql()).toContain("'app_invoices'")
  })
  it('counts only tables that do not exist', async () => {
    const db = { from: (t: string) => ({ select: () => ({ limit: async () => ({ error: t === 'gone' ? { code: 'PGRST205' } : t === 'busy' ? { code: '57014', message: 'timeout' } : null }) }) }) }
    expect(await missingTables(db, ['here', 'gone', 'busy'])).toEqual(['gone'])
  })
  it('is checked every day', () => {
    expect(readFileSync('src/app/api/cron/connection-health/route.ts', 'utf8')).toContain('missingTables(')
  })
})
