// A small in-memory stand-in for the Supabase client, for route tests that need to see who can read or change whose rows.
// It supports the query shapes the routes use (select, insert, update, delete, upsert with eq/neq/in/is/order/limit/single/maybeSingle)
// and keeps a log of every call so a test can say "nothing was written".

type Row = Record<string, unknown>
export interface Call { op: string; table: string; patch?: Row; rows?: Row[] }

export class FakeDb {
  tables: Record<string, Row[]>
  log: Call[] = []
  private next = 1
  constructor(seed: Record<string, Row[]> = {}) { this.tables = JSON.parse(JSON.stringify(seed)) }
  from = (table: string) => new Query(this, table)
  rows(table: string): Row[] { return (this.tables[table] ??= []) }
  newId(): string { return `gen-${this.next++}` }
  writes(): Call[] { return this.log.filter(c => c.op !== 'select') }
}

class Query implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
  private tests: ((r: Row) => boolean)[] = []
  private patch: Row = {}
  private incoming: Row[] = []
  private asked = false
  private one: 'single' | 'maybe' | null = null
  private sort: { col: string; asc: boolean } | null = null
  private cap = Infinity
  constructor(private db: FakeDb, private table: string) {}

  select() { this.asked = true; return this }
  insert(rows: Row | Row[]) { this.op = 'insert'; this.incoming = Array.isArray(rows) ? rows : [rows]; return this }
  upsert(rows: Row | Row[]) { this.op = 'upsert'; this.incoming = Array.isArray(rows) ? rows : [rows]; return this }
  update(patch: Row) { this.op = 'update'; this.patch = patch; return this }
  delete() { this.op = 'delete'; return this }
  eq(col: string, v: unknown) { this.tests.push(r => r[col] === v); return this }
  neq(col: string, v: unknown) { this.tests.push(r => r[col] !== v); return this }
  in(col: string, vs: unknown[]) { this.tests.push(r => vs.includes(r[col])); return this }
  is(col: string, v: unknown) { this.tests.push(r => (r[col] ?? null) === v); return this }
  order(col: string, o?: { ascending?: boolean }) { this.sort = { col, asc: o?.ascending !== false }; return this }
  limit(n: number) { this.cap = n; return this }
  single() { this.one = 'single'; return this }
  maybeSingle() { this.one = 'maybe'; return this }

  private run(): { data: unknown; error: { message: string } | null } {
    const all = this.db.rows(this.table)
    const hit = () => all.filter(r => this.tests.every(t => t(r)))
    this.db.log.push({ op: this.op, table: this.table, patch: this.op === 'update' ? this.patch : undefined, rows: this.incoming.length ? this.incoming : undefined })
    let out: Row[] = []
    if (this.op === 'select') {
      out = hit()
      if (this.sort) { const { col, asc } = this.sort; out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1)) }
      out = out.slice(0, this.cap).map(r => ({ ...r }))
    } else if (this.op === 'insert' || this.op === 'upsert') {
      for (const r of this.incoming) { const row = { id: this.db.newId(), ...r }; all.push(row); out.push({ ...row }) }
    } else if (this.op === 'update') {
      for (const r of hit()) { Object.assign(r, this.patch); out.push({ ...r }) }
    } else if (this.op === 'delete') {
      for (const r of hit()) { all.splice(all.indexOf(r), 1); out.push({ ...r }) }
    }
    const returns = this.op === 'select' || this.asked
    if (this.one === 'single') return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: out.length ? 'multiple rows' : 'no rows' } }
    if (this.one === 'maybe') return { data: out[0] ?? null, error: null }
    return { data: returns ? out : null, error: null }
  }
  then<A, B>(ok?: ((v: { data: unknown; error: { message: string } | null }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, no)
  }
}
