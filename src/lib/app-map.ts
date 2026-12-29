// A map of the app, read from its own files: the screens, the tables, and what the table rules say about who can read and write.
// It reports what the SQL in the project says, not what is in the live database.
import { routesOf, tablesOf } from '@/lib/project-docs'

type Files = Record<string, { content?: string } | string>
export interface MapTable { table: string; columns: string[]; locked: boolean; rules: string[]; /** Tables this one points at. */ refs: string[] }
export interface AppMap { screens: string[]; tables: MapTable[] }

const text = (v: Files[string]) => (typeof v === 'string' ? v : (v?.content ?? ''))
const bare = (name: string) => name.replace(/"/g, '').replace(/^public\./i, '').toLowerCase()

export function appMap(files: Files): AppMap {
  const sql = Object.entries(files).filter(([p]) => /\.sql(\.txt)?$/.test(p)).map(([, v]) => text(v)).join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ')
  const locked = new Set([...sql.matchAll(/\balter\s+table\s+(?:if\s+exists\s+)?([\w."]+)\s+enable\s+row\s+level\s+security/gi)].map(m => bare(m[1])))
  const rules = new Map<string, Set<string>>()
  for (const m of sql.matchAll(/\bcreate\s+policy\s+(?:"[^"]*"|\w+)\s+on\s+([\w."]+)([\s\S]*?);/gi)) {
    const body = m[2]
    const action = (/\bfor\s+(select|insert|update|delete|all)\b/i.exec(body)?.[1] ?? 'all').toLowerCase()
    const verb = { select: 'read', insert: 'add', update: 'change', delete: 'remove', all: 'do everything with' }[action]!
    const who = /auth\.uid\s*\(\)/i.test(body) ? 'signed-in people matched to their own id' : /\b(using|check)\s*\(\s*true\s*\)/i.test(body) ? 'anyone' : 'those the rule allows'
    const table = bare(m[1])
    if (!rules.has(table)) rules.set(table, new Set())
    rules.get(table)!.add(`${who} can ${verb} rows`)
  }
  // Which other tables each table points at, from "references" in its definition or in a later alter.
  const refs = new Map<string, Set<string>>()
  for (const m of sql.matchAll(/\b(?:create|alter)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?:only\s+)?([\w."]+)([\s\S]*?);/gi)) {
    const from = bare(m[1])
    for (const r of m[2].matchAll(/\breferences\s+([\w."]+)/gi)) {
      if (!refs.has(from)) refs.set(from, new Set())
      refs.get(from)!.add(bare(r[1]))
    }
  }
  return {
    screens: routesOf(files),
    tables: tablesOf(files).map(t => ({ ...t, locked: locked.has(bare(t.table)), refs: [...(refs.get(bare(t.table)) ?? [])], rules: [...(rules.get(bare(t.table)) ?? [])] })),
  }
}
