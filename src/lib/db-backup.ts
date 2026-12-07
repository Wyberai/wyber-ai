// A copy of the rows in an app owner's own database, as one file they keep. It reads only. It is not a full database backup: logins, uploaded files,
// rules and functions are not in it, and putting rows back is not automatic.

export type RunSql = (query: string) => Promise<unknown>
export const MAX_ROWS = 10_000
export const MAX_TABLES = 60

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`

export interface Backup { takenAt: string; note: string; tables: Record<string, { rows: unknown[]; total: number; truncated: boolean }>; skipped: string[] }

export async function backupRows(run: RunSql, now = new Date()): Promise<Backup> {
  const list = await run(`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`) as { name: string }[]
  if (!Array.isArray(list)) throw new Error('The database did not answer as expected.')
  const out: Backup = { takenAt: now.toISOString(), note: 'Rows of the tables in the public schema. Logins, uploaded files, rules and functions are not included.', tables: {}, skipped: list.slice(MAX_TABLES).map(t => t.name) }
  for (const { name } of list.slice(0, MAX_TABLES)) {
    try {
      const table = `public.${ident(name)}`
      const [{ total }] = await run(`select count(*)::int as total from ${table}`) as { total: number }[]
      const rows = await run(`select * from ${table} limit ${MAX_ROWS}`) as unknown[]
      out.tables[name] = { rows, total: Number(total), truncated: Number(total) > MAX_ROWS }
    } catch { out.skipped.push(name) }
  }
  return out
}
