// Queries for looking at the owner's own rows. Reading only.
export const PAGE_SIZE = 25
const MAX_CELL = 200

export const listSql = `select c.relname as table_name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1 limit 200;`

/** One more row than shown, to know whether there is a next page. */
export const rowsSql = (table: string, page: number) => `select * from public."${table.replace(/"/g, '""')}" order by ctid limit ${PAGE_SIZE + 1} offset ${Math.min(page, 10_000) * PAGE_SIZE};`

export function trimRows(result: unknown): { rows: Record<string, string>[]; more: boolean } {
  const all = Array.isArray(result) ? (result as Record<string, unknown>[]) : []
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return s.length > MAX_CELL ? `${s.slice(0, MAX_CELL)}…` : s
  }
  return { rows: all.slice(0, PAGE_SIZE).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v)]))), more: all.length > PAGE_SIZE }
}
