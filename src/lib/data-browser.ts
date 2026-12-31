// Queries for looking at the owner's own rows. Reading only.
export const PAGE_SIZE = 25
const MAX_CELL = 200

export const listSql = `select c.relname as table_name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1 limit 200;`

/** One more row than shown, to know whether there is a next page. */
export const rowsSql = (table: string, page: number) => `select * from public."${table.replace(/"/g, '""')}" order by ctid limit ${PAGE_SIZE + 1} offset ${Math.min(page, 10_000) * PAGE_SIZE};`

/** Names, sizes and dates of what is stored. The files themselves are not fetched. */
export const filesSql = `select bucket_id as bucket, name, coalesce(metadata->>'size', '') as size, to_char(updated_at, 'YYYY-MM-DD HH24:MI') as changed from storage.objects order by updated_at desc limit 100;`

/** The slowest kinds of query the database has run. Values in them are already replaced by $1 and so on. */
export const slowSql = `select round(mean_exec_time::numeric, 1) as average_ms, calls, left(regexp_replace(query, '\\s+', ' ', 'g'), 200) as query from pg_stat_statements order by mean_exec_time desc limit 15;`

export function trimRows(result: unknown, size = PAGE_SIZE): { rows: Record<string, string>[]; more: boolean } {
  const all = Array.isArray(result) ? (result as Record<string, unknown>[]) : []
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return s.length > MAX_CELL ? `${s.slice(0, MAX_CELL)}…` : s
  }
  return { rows: all.slice(0, size).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v)]))), more: all.length > size }
}

const MAX_QUERY = 4000

/**
 * The owner's own question, run so that it can only read: one statement, wrapped as a sub-query (which refuses writes written
 * into it) inside a read-only transaction (which refuses functions that write).
 */
export function readOnlyQuery(input: string): { sql: string } | { error: string } {
  const q = input.trim().replace(/;\s*$/, '').trim()
  if (!q) return { error: 'Write a query first.' }
  if (q.length > MAX_QUERY) return { error: 'That query is too long.' }
  if (q.includes(';')) return { error: 'One query at a time, without semicolons.' }
  if (!/^(select|with)\b/i.test(q)) return { error: 'Only queries that start with select or with can be run here.' }
  return { sql: `set transaction read only;\nselect * from (\n${q}\n) as _asked limit 101;` }
}
