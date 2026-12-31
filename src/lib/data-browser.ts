// Queries for looking at the owner's own rows, and for changing one value of one row when that is switched on.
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

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`
/** A value as text the database converts to the column's own type. */
const literal = (v: string | null) => (v === null ? 'null' : `'${v.replace(/'/g, "''")}'`)

/** The last day of the project's own logs, newest first. */
export const LOG_SOURCES = { functions: 'function_logs', database: 'postgres_logs' } as const
export const logsSql = (source: keyof typeof LOG_SOURCES) => `select timestamp, event_message from ${LOG_SOURCES[source]} order by timestamp desc limit 50`

/** The columns of a table and which of them identify a row. */
export const columnsSql = (table: string) => `select a.attname as name, coalesce(a.attnum = any(i.indkey), false) as key from pg_attribute a left join pg_index i on i.indrelid = a.attrelid and i.indisprimary where a.attrelid = 'public.${ident(table).replace(/'/g, "''")}'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum;`

/**
 * Changes one value in one row, named by its whole primary key, so it can never reach a second row. Returns why not when it
 * cannot be done safely.
 */
export function updateSql(table: string, columns: { name: string; key: boolean }[], row: Record<string, string>, column: string, value: string | null): { sql: string } | { error: string } {
  const keys = columns.filter(c => c.key).map(c => c.name)
  if (!keys.length) return { error: 'This table has no primary key, so one row cannot be picked out safely. Edit it in Supabase.' }
  if (!columns.some(c => c.name === column)) return { error: 'No such column.' }
  if (keys.includes(column)) return { error: 'The column that identifies the row cannot be changed here.' }
  // Long values are shown cut short; saving one back would throw away the rest.
  if (value?.endsWith('…')) return { error: 'That value looks cut short. Edit it in Supabase so nothing is lost.' }
  if (value !== null && value.length > MAX_CELL) return { error: 'That value is too long to edit here.' }
  if (keys.some(k => !row[k] || row[k].endsWith('…'))) return { error: 'This row cannot be picked out from what is shown. Edit it in Supabase.' }
  return { sql: `update public.${ident(table)} set ${ident(column)} = ${literal(value)} where ${keys.map(k => `${ident(k)} = ${literal(row[k])}`).join(' and ')} returning 1 as changed;` }
}

/** The statement words of some SQL, with text, names, comments and function bodies taken out, so only real commands are left. */
export function sqlWords(sql: string): string[] {
  const bare = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|(\$[A-Za-z_]*\$)[\s\S]*?\1/g, ' ')
  // Anything left open would hide what follows it from this check.
  if (/'|"|\$[A-Za-z_]*\$|\/\*/.test(bare)) return []
  return bare.toLowerCase().match(/[a-z_]+/g) ?? []
}

/**
 * A change run for real and then thrown away, to learn whether it works on the live data. Anything that could end the
 * transaction early is refused, since what came after it would stay.
 */
export function trialSql(change: string): { sql: string } | { error: string } {
  const text = change.trim().replace(/;?\s*$/, ';')
  if (text.length < 2) return { error: 'Write the change to try.' }
  if (text.length > 20_000) return { error: 'That is too long to try here.' }
  // A backslash can change where a piece of text ends.
  if (text.includes('\\')) return { error: 'Changes containing a backslash cannot be tried here.' }
  if (/\/\*[^]*\/\*/.test(text)) return { error: 'Use one-line comments here.' }
  const words = sqlWords(text)
  if (!words.length) return { error: 'This could not be read. Check for an unclosed quote or comment.' }
  const ending = words.find(w => ['commit', 'rollback', 'end', 'abort', 'begin', 'start', 'savepoint', 'prepare', 'call', 'do'].includes(w))
  // CASE … END is ordinary SQL.
  if (ending && !(ending === 'end' && words.includes('case') && words.filter(w => w === 'end').length <= words.filter(w => w === 'case').length && !words.some(w => ['commit', 'rollback', 'abort', 'begin', 'start', 'savepoint', 'prepare', 'call', 'do'].includes(w)))) {
    return { error: `"${ending}" cannot be tried here, because it could make the change stick.` }
  }
  return { sql: `begin;\nset local lock_timeout = '3s';\nset local statement_timeout = '20s';\n${text}\nrollback;` }
}
