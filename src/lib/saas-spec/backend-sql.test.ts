import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { planSaas, renderSaas } from './index'
import { DEMO_SAAS, demoSiteCopy } from './demo-models'
import { renderBackendSql, BACKEND_SQL_PATH } from './backend-sql'
import { tablesWithoutRls, openWritePolicies } from '../security-data-access'

const rendered = DEMO_SAAS.map(d => {
  const spec = planSaas(d.prompt, { seed: d.seed, currency: d.currency })
  return { d, files: renderSaas(spec, structuredClone(d.model), demoSiteCopy(spec.site, d.copy)).files }
})

// The database rules are checked for real against a throwaway Postgres outside this suite. Set SAAS_SQL_OUT to write
// every demo product's SQL and model there for that check.
if (process.env.SAAS_SQL_OUT) {
  fs.mkdirSync(process.env.SAAS_SQL_OUT, { recursive: true })
  for (const { d } of rendered) fs.writeFileSync(path.join(process.env.SAAS_SQL_OUT, `${d.key}.json`), JSON.stringify({ sql: renderBackendSql(d.model.app), model: d.model.app }))
}

describe.each(rendered.map(r => [r.d.key, r] as const))('the %s product', (_key, { d, files }) => {
  const sql = files[BACKEND_SQL_PATH]
  it('has a table for every kind of record, each with row-level security and no open write rule', () => {
    const asSql = { 'database.sql': { content: sql } }
    expect((sql.match(/create table if not exists public\.app_/g) ?? []).length).toBe(d.model.app.entities.length)
    expect(tablesWithoutRls(asSql)).toEqual([])
    expect(openWritePolicies(asSql)).toEqual([])
  })
  it('cannot be run by the editor on its own, which runs new .sql files', () => {
    expect(Object.keys(files).filter(p => p.endsWith('.sql'))).toEqual([])
  })
  it('says plainly that the app does not use it yet', () => {
    expect(files['backend/README.md']).toContain('Nothing in it talks to this database yet')
  })
  it('offers Log in on the website, to the sign-in tab', () => {
    expect(files['src/Site.tsx'].match(/#\/app\/login/g)!.length).toBeGreaterThanOrEqual(2)
    expect(files['src/saas/AuthPage.tsx']).toContain("startsWith('#/app/login') ? 'in' : 'up'")
  })
})

describe('free-form SaaS builds are told the same', () => {
  it('asks for a Log in link that leads to the dashboard', () => {
    expect(fs.readFileSync('src/lib/saas-ready.ts', 'utf8')).toContain('visible "Log in" link')
  })
})

describe('names and choices from the model cannot break out of the SQL', () => {
  const sql = renderBackendSql({ appName: 'x\ndrop table a;', entities: [{ id: 'order; drop table y', label: 'O', singular: 'O', title: 't', blurb: '', sample: [], fields: [
    { id: 'user', label: 'U', type: 'text' }, { id: 'User', label: 'U2', type: 'text' }, { id: '1st', label: 'F', type: 'number' },
    { id: 'state', label: 'S', type: 'select', options: ["it's", "'); drop table z; --"] },
  ] }] })
  it('cleans identifiers, avoids reserved and repeated names, and quotes choices', () => {
    expect(sql).toContain('public.app_order_drop_table_y')
    expect(sql).toMatch(/\n  f_user text/)
    expect(sql).toMatch(/\n  f_1st numeric/)
    expect(sql).toContain("check (state in ('it''s', '''); drop table z; --'))")
    expect(sql.split('\n')[0]).toBe('-- x drop table a;: database for Supabase.')
  })
})

if (process.env.SAAS_PROJECT_OUT) {
  const { sanitizeFiles } = await import('../sanitize-files')
  const { files } = rendered[0]
  const project = sanitizeFiles(Object.fromEntries(Object.entries(files).map(([p, content]) => [p, { content }]))) as Record<string, { content: string }>
  for (const [p, f] of Object.entries(project)) {
    const to = path.join(process.env.SAAS_PROJECT_OUT, p)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, f.content)
  }
}
