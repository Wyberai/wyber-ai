import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { trustedConnector, clearUntrustedConnector } from './trusted-connector'

function world(savedBy: string | null) {
  const tables: Tables = {
    projects: [{ id: 'p', user_id: 'OWNER', org_id: 'W' }],
    organization_members: [{ org_id: 'W', user_id: 'MEMBER', role: 'member' }, { org_id: 'W', user_id: 'LOOKER', role: 'viewer' }],
    project_collaborators: [
      { project_id: 'p', owner_id: 'OWNER', collaborator_id: 'EDITOR', role: 'editor', status: 'accepted' },
      { project_id: 'p', owner_id: 'OWNER', collaborator_id: 'VIEWER', role: 'viewer', status: 'accepted' },
    ],
    project_connectors: savedBy === null ? [] : [{ id: 'c', project_id: 'p', service: 'supabase', user_id: savedBy, config: { url: 'https://db.example' } }],
  }
  return { tables, db: makeFakeDb(tables) }
}
const read = (savedBy: string | null) => trustedConnector(world(savedBy).db, 'p', 'supabase', 'config')

describe('which saved connections the server uses', () => {
  it.each(['OWNER', 'MEMBER', 'EDITOR'])('one saved by %s is used', async who => {
    expect(await read(who)).toMatchObject({ config: { url: 'https://db.example' } })
  })
  it.each(['STRANGER', 'VIEWER', 'LOOKER', ''])('one saved by %s is ignored', async who => {
    expect(await read(who)).toBeNull()
  })
  it('no connection is null', async () => {
    expect(await read(null)).toBeNull()
  })
})

describe('freeing a slot taken by an untrusted connection', () => {
  const clear = async (savedBy: string, caller: string) => {
    const w = world(savedBy)
    const removed = await clearUntrustedConnector(w.db, 'p', 'supabase', caller)
    return { removed, left: w.tables.project_connectors.length }
  }
  it('the owner can replace a stranger row', async () => {
    expect(await clear('STRANGER', 'OWNER')).toEqual({ removed: true, left: 0 })
  })
  it('a trusted row is never removed', async () => {
    expect(await clear('OWNER', 'EDITOR')).toEqual({ removed: false, left: 1 })
    expect(await clear('MEMBER', 'OWNER')).toEqual({ removed: false, left: 1 })
  })
  it('someone who cannot change the project removes nothing', async () => {
    for (const caller of ['STRANGER', 'VIEWER']) expect(await clear('OTHER', caller)).toEqual({ removed: false, left: 1 })
  })
})

describe('no server path trusts a connection just because it names the project', () => {
  const src = (p: string) => fs.readFileSync(p, 'utf8')
  const all = (fs.readdirSync('src', { recursive: true }) as string[])
    .map(f => path.join('src', f).replaceAll('\\', '/'))
    .filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f))

  it('every read of the table either names the user, goes through the check, or is a known safe case', () => {
    const risky: string[] = []
    for (const file of all) {
      const text = src(file)
      for (const m of text.matchAll(/from\('project_connectors'\)\s*(?:\r?\n\s*)?\.select\(([^)]*)\)((?:\s*\.(?:eq|in|gte|order|limit|single|maybeSingle)\([^)]*\))*)/g)) {
        const [, columns, filters] = m
        if (!/'project_id'/.test(filters)) continue
        if (/'user_id'/.test(filters) || /user_id/.test(columns)) continue
        risky.push(file)
      }
    }
    expect(risky).toEqual([])
  })

  it('the new import sits with the imports, not inside the sample code the AI copies into apps', () => {
    const route = src('src/app/api/generate/route.ts')
    expect(route.indexOf("from '@/lib/trusted-connector'")).toBeLessThan(route.indexOf('const client = ownKeyAware(new Anthropic'))
    expect(route.split("from '@/lib/trusted-connector'")).toHaveLength(2)
  })

  it('the migration adds rules that apply on top of any other rule', () => {
    const sql = src('supabase/migrations/20261201000000_connector_write_rule.sql')
    expect(sql.match(/as restrictive for (insert|update)/g)).toHaveLength(2)
    expect(sql).toContain('security definer')
  })
})
