import { NEEDED_TABLES } from './needed-tables'

type Probe = { from: (table: string) => { select: (columns: string) => { limit: (n: number) => PromiseLike<{ error: { code?: string; message?: string } | null }> } } }

/** The tables the database says do not exist. Any other trouble (a timeout, a permission) is not counted as missing. */
export async function missingTables(db: Probe, tables: readonly string[] = NEEDED_TABLES): Promise<string[]> {
  const out: string[] = []
  for (let i = 0; i < tables.length; i += 10) {
    const batch = tables.slice(i, i + 10)
    const results = await Promise.all(batch.map(async t => {
      // Not a head-only request: that comes back with no body, so no reason could be read from it.
      const { error } = await db.from(t).select('*').limit(0)
      return error && (error.code === 'PGRST205' || error.code === '42P01' || /does not exist|could not find the table/i.test(error.message ?? '')) ? t : null
    }))
    out.push(...results.filter((t): t is string => !!t))
  }
  return out
}
