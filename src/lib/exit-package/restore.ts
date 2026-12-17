// Puts the rows of an exit package back into a database. Insert-only: a table that already has rows is left exactly as it is, and
// nothing is updated, replaced or deleted. Tables go in the order their links require (a customer before their orders).

import type { Db, ForeignKey } from './db'

export const BATCH = 500

/** Tables sorted so the ones others point to come first. Tables that point at each other end up last, in the order given. */
export function restoreOrder(tables: string[], keys: ForeignKey[]): string[] {
  const have = new Set(tables)
  const needs = new Map<string, Set<string>>(tables.map(t => [t, new Set<string>()]))
  for (const k of keys) if (have.has(k.table) && have.has(k.references) && k.table !== k.references) needs.get(k.table)!.add(k.references)
  const out: string[] = []
  const left = new Set(tables)
  for (;;) {
    const ready = tables.filter(t => left.has(t) && [...needs.get(t)!].every(d => !left.has(d)))
    if (!ready.length) break
    for (const t of ready) { out.push(t); left.delete(t) }
  }
  return [...out, ...tables.filter(t => left.has(t))]
}

export type TableState = 'ready' | 'has-rows' | 'no-table' | 'no-rows'
export interface PlanLine { table: string; rows: number; state: TableState }

export async function planRestore(db: Db, wanted: { table: string; rows: number }[]): Promise<PlanLine[]> {
  const [present, keys] = await Promise.all([db.tables(), db.foreignKeys()])
  const have = new Set(present)
  const order = restoreOrder(wanted.map(w => w.table), keys)
  const lines: PlanLine[] = []
  for (const table of order) {
    const rows = wanted.find(w => w.table === table)?.rows ?? 0
    if (!have.has(table)) lines.push({ table, rows, state: 'no-table' })
    else if (!rows) lines.push({ table, rows, state: 'no-rows' })
    else lines.push({ table, rows, state: (await db.count(table)) > 0 ? 'has-rows' : 'ready' })
  }
  return lines
}

/** The reason a database refused rows, in words an owner can act on. */
export function restoreReason(error: unknown): string {
  const text = String((error as { message?: string })?.message ?? error)
  if (/foreign key/i.test(text) && /auth\.users|"users"|_user_id_fkey|user_id/i.test(text)) return 'These rows belong to people who signed up in the old database. They do not exist here yet, so the rows were not added. Have them sign up again, or restore the full database from your Supabase backup.'
  if (/foreign key/i.test(text)) return 'These rows point at records that are not here yet, so they were not added.'
  if (/duplicate key|already exists/i.test(text)) return 'Some of these rows are already in the table, so nothing more was added.'
  if (/not-null|null value/i.test(text)) return 'A required value is missing in these rows, so they were not added.'
  return 'The database refused these rows, so they were not added.'
}

export interface RestoreReport { table: string; wanted: number; added: number; skipped?: 'has-rows' | 'no-table'; problem?: string }

/** Adds one table's rows in batches. Stops at the first batch the database refuses, and says how far it got. */
export async function restoreTable(db: Db, table: string, rows: Record<string, unknown>[], onBatch?: (added: number) => void): Promise<RestoreReport> {
  const present = await db.tables()
  if (!present.includes(table)) return { table, wanted: rows.length, added: 0, skipped: 'no-table' }
  if ((await db.count(table)) > 0) return { table, wanted: rows.length, added: 0, skipped: 'has-rows' }
  let added = 0
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH)
    try { await db.insert(table, batch) } catch (e) { return { table, wanted: rows.length, added, problem: restoreReason(e) } }
    added += batch.length
    onBatch?.(added)
  }
  return { table, wanted: rows.length, added }
}

export type BatchResult = { added: number } | { skipped: 'has-rows' | 'no-table' } | { problem: string }

/** One batch, as the screen sends them. The first batch of a table is refused if the table already has rows. */
export async function insertBatch(db: Db, table: string, rows: Record<string, unknown>[], first: boolean): Promise<BatchResult> {
  if (rows.length > BATCH) return { problem: 'That batch is too large.' }
  if (!(await db.tables()).includes(table)) return { skipped: 'no-table' }
  if (first && (await db.count(table)) > 0) return { skipped: 'has-rows' }
  try { await db.insert(table, rows) } catch (e) { return { problem: restoreReason(e) } }
  return { added: rows.length }
}
