// Runs the SQL a build wrote against someone's own database. Run as one script first. If the database stops at something that is
// already there (a table or policy from an earlier build), the script did not finish, so the rest is run one statement at a time and
// only the "already there" ones are passed over. Before this, that case was reported as done while later statements never ran.

import { splitStatements } from './sql-safety'

export type RunSql = (query: string) => Promise<unknown>
export type ApplyResult = { applied: true; note?: 'already-exists' } | { applied: false; error: string }

const THERE = /already exists/i

export async function applySql(run: RunSql, sql: string): Promise<ApplyResult> {
  try { await run(sql); return { applied: true } } catch (first) {
    if (!THERE.test(String(first))) return { applied: false, error: String(first).slice(0, 500) }
  }
  for (const statement of splitStatements(sql)) {
    try { await run(statement) } catch (e) {
      if (!THERE.test(String(e))) return { applied: false, error: String(e).slice(0, 500) }
    }
  }
  return { applied: true, note: 'already-exists' }
}
