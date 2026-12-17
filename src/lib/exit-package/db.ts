// What the exit package needs from a database, as a small interface. The real one speaks SQL to the owner's own Supabase; tests use a
// plain in-memory one. Nothing here reads or writes anything outside the public schema.

export type RunSql = (query: string) => Promise<unknown>

export interface ForeignKey { table: string; references: string }

export interface Db {
  tables(): Promise<string[]>
  count(table: string): Promise<number>
  page(table: string, offset: number, limit: number): Promise<unknown[]>
  foreignKeys(): Promise<ForeignKey[]>
  /** Adds rows. Never updates or replaces one that is already there. */
  insert(table: string, rows: Record<string, unknown>[]): Promise<void>
}

export const ident = (name: string) => `"${name.replace(/"/g, '""')}"`
const qualified = (table: string) => `public.${ident(table)}`

/** A dollar-quote tag that does not appear in the text, so row contents can never end the quoted block early. */
export function dollarTag(text: string): string {
  let tag = ''
  do tag = `$w${Math.random().toString(36).slice(2, 10)}$`
  while (text.includes(tag))
  return tag
}

export function sqlDb(run: RunSql): Db {
  const rowsOf = async <T,>(q: string): Promise<T[]> => {
    const out = await run(q)
    if (!Array.isArray(out)) throw new Error('The database did not answer as expected.')
    return out as T[]
  }
  return {
    async tables() {
      const list = await rowsOf<{ name: string }>(`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition order by 1`)
      return list.map(r => r.name)
    },
    async count(table) {
      const [row] = await rowsOf<{ total: number }>(`select count(*)::int as total from ${qualified(table)}`)
      return Number(row?.total ?? 0)
    },
    page(table, offset, limit) {
      return rowsOf<unknown>(`select * from ${qualified(table)} order by tableoid, ctid offset ${Math.max(0, Math.floor(offset))} limit ${Math.max(1, Math.floor(limit))}`)
    },
    async foreignKeys() {
      const list = await rowsOf<{ t: string; r: string }>(`select c.conrelid::regclass::text as t, c.confrelid::regclass::text as r from pg_constraint c join pg_namespace n on n.oid = c.connamespace where c.contype = 'f' and n.nspname = 'public'`)
      const bare = (s: string) => s.replace(/^public\./, '').replace(/^"|"$/g, '').replace(/""/g, '"')
      return list.map(r => ({ table: bare(r.t), references: bare(r.r) }))
    },
    async insert(table, rows) {
      if (!rows.length) return
      const generated = await rowsOf<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = '${table.replace(/'/g, "''")}' and is_generated = 'ALWAYS'`)
      const skip = new Set(generated.map(g => g.column_name))
      const columns = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(c => !skip.has(c))
      if (!columns.length) return
      const json = JSON.stringify(rows)
      const tag = dollarTag(json)
      const list = columns.map(ident).join(', ')
      await run(`insert into ${qualified(table)} (${list}) overriding system value select ${list} from json_populate_recordset(null::${qualified(table)}, ${tag}${json}${tag}::json)`)
    },
  }
}
