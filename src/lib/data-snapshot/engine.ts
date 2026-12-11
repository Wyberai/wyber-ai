// Data snapshots for an app's own Postgres (Supabase): copy every table of the public schema, and put it back.
//
// The engine only needs a function that runs SQL and returns rows, so it behaves the same against Supabase (Management API) and, in
// tests, a real in-memory Postgres. Rules it keeps:
//  - Rows are read as JSON *text* and never parsed in JavaScript, so big numbers (bigint ids, numerics) keep every digit.
//  - Restore loads the rows into staging tables first, checks the counts, and only then swaps them in with ONE statement that either
//    fully happens or does not happen at all. Staging tables are always dropped afterwards.
//  - It never deletes anything it was not asked to replace, never uses CASCADE, and refuses (changing nothing) when it cannot be safe.

export type Row = Record<string, unknown>
export type Run = (sql: string) => Promise<Row[]>

export interface ColumnMeta { name: string; type: string; /** a stored generated column cannot be inserted into */ generated: boolean; /** identity "always" needs OVERRIDING SYSTEM VALUE */ identityAlways: boolean; /** has a sequence that must be moved on after a restore */ hasSeq: boolean }
export interface TableMeta { name: string; columns: ColumnMeta[]; pk: string[]; /** tables this one points at (foreign keys), inside public */ refs: string[] }
export interface SnapshotTable { meta: TableMeta; /** each entry is one row as JSON text */ rows: string[] }
export interface Snapshot {
  version: 1
  createdAt: string
  label: string
  reason: 'manual' | 'before-restore' | 'before-change' | 'daily'
  tables: SnapshotTable[]
  skipped: { name: string; reason: string }[]
}

export const LIMITS = { rowsPerTable: 100_000, totalChars: 30_000_000, pageRows: 1000, insertChars: 600_000 }

export const q = (ident: string): string => `"${ident.replace(/"/g, '""')}"`
const qt = (table: string): string => `public.${q(table)}`
const lit = (s: string): string => `'${s.replace(/'/g, "''")}'`

/** A dollar-quote tag that does not appear in the text, so any JSON can sit inside it safely. */
export function dollarQuote(text: string): string {
  let tag = 'wyb'
  while (text.includes(`$${tag}$`)) tag += 'x'
  return `$${tag}$${text}$${tag}$`
}

const asBool = (v: unknown): boolean => v === true || v === 't' || v === 'true'

export async function readSchema(run: Run): Promise<TableMeta[]> {
  const tables = await run(`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and c.relname not like 'wyber\\_stage\\_%'
    and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e') order by c.relname`)
  const cols = await run(`select c.relname as t, a.attname as name, format_type(a.atttypid, a.atttypmod) as type,
      (a.attgenerated <> '') as generated, (a.attidentity = 'a') as always,
      (pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) is not null) as has_seq
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped order by c.relname, a.attnum`)
  const pks = await run(`select c.relname as t, a.attname as name, k.ord from pg_index i
    join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
    join lateral unnest(i.indkey) with ordinality as k(attnum, ord) on true
    join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
    where n.nspname = 'public' and i.indisprimary order by c.relname, k.ord`)
  const fks = await run(`select c.relname as t, r.relname as ref from pg_constraint k
    join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_class r on r.oid = k.confrelid join pg_namespace rn on rn.oid = r.relnamespace
    where k.contype = 'f' and n.nspname = 'public' and rn.nspname = 'public'`)
  return tables.map(t => {
    const name = String(t.name)
    return {
      name,
      columns: cols.filter(c => c.t === name).map(c => ({ name: String(c.name), type: String(c.type), generated: asBool(c.generated), identityAlways: asBool(c.always), hasSeq: asBool(c.has_seq) })),
      pk: pks.filter(p => p.t === name).map(p => String(p.name)),
      refs: [...new Set(fks.filter(f => f.t === name && f.ref !== name).map(f => String(f.ref)))],
    }
  })
}

export async function countRows(run: Run, table: string): Promise<number> {
  const r = await run(`select count(*)::text as n from ${qt(table)}`)
  return Number(r[0]?.n ?? 0)
}

/** Copies every public table (within the limits). Tables over a limit are listed in `skipped` with the reason, never silently dropped. */
export async function takeSnapshot(run: Run, opts: { label?: string; reason?: Snapshot['reason']; now?: Date } = {}): Promise<Snapshot> {
  const schema = await readSchema(run)
  const out: Snapshot = { version: 1, createdAt: (opts.now ?? new Date()).toISOString(), label: opts.label ?? '', reason: opts.reason ?? 'manual', tables: [], skipped: [] }
  let chars = 0
  for (const meta of schema) {
    const n = await countRows(run, meta.name)
    if (n > LIMITS.rowsPerTable) { out.skipped.push({ name: meta.name, reason: `${n} rows is more than the ${LIMITS.rowsPerTable} a snapshot holds` }); continue }
    const order = meta.pk.length ? meta.pk.map(q).join(', ') : 'ctid'
    const rows: string[] = []
    let tableChars = 0
    for (let offset = 0; offset < n; offset += LIMITS.pageRows) {
      const page = await run(`select to_jsonb(t)::text as r from ${qt(meta.name)} t order by ${order} limit ${LIMITS.pageRows} offset ${offset}`)
      for (const p of page) { const s = String(p.r); rows.push(s); tableChars += s.length }
      if (page.length < LIMITS.pageRows) break
    }
    if (chars + tableChars > LIMITS.totalChars) { out.skipped.push({ name: meta.name, reason: 'the snapshot would be too large with this table in it' }); continue }
    chars += tableChars
    out.tables.push({ meta, rows })
  }
  return out
}

export interface PlanLine { table: string; now: number; inSnapshot: number; action: 'replace' | 'missing' }
export interface RestorePlan { ok: boolean; lines: PlanLine[]; problems: string[]; warnings: string[]; order: string[] }

/** What a restore would do, without changing anything. `ok` is false when it must refuse. */
export async function planRestore(run: Run, snap: Snapshot): Promise<RestorePlan> {
  const problems: string[] = [], warnings: string[] = []
  if (snap.version !== 1) problems.push('This snapshot was made by a version this page does not understand.')
  const live = await readSchema(run)
  const liveByName = new Map(live.map(t => [t.name, t]))
  const lines: PlanLine[] = []
  const restorable: SnapshotTable[] = []
  for (const t of snap.tables) {
    const cur = liveByName.get(t.meta.name)
    if (!cur) { lines.push({ table: t.meta.name, now: 0, inSnapshot: t.rows.length, action: 'missing' }); warnings.push(`The table "${t.meta.name}" no longer exists, so it was left out.`); continue }
    lines.push({ table: t.meta.name, now: await countRows(run, t.meta.name), inSnapshot: t.rows.length, action: 'replace' })
    restorable.push(t)
    const liveCols = new Set(cur.columns.map(c => c.name))
    const dropped = t.meta.columns.filter(c => !liveCols.has(c.name)).map(c => c.name)
    if (dropped.length) warnings.push(`"${t.meta.name}": the columns ${dropped.join(', ')} no longer exist, so those values are not restored.`)
    const added = cur.columns.filter(c => !c.generated && !t.meta.columns.some(o => o.name === c.name)).map(c => c.name)
    if (added.length) warnings.push(`"${t.meta.name}": the columns ${added.join(', ')} are new since the snapshot and will be empty or take their default.`)
  }
  // Parents before children, so the swap never meets a row pointing at one that is not there yet.
  const names = new Set(restorable.map(t => t.meta.name))
  const order: string[] = []
  const seen = new Set<string>()
  const visiting = new Set<string>()
  let cycle = false
  const visit = (n: string) => {
    if (seen.has(n)) return
    if (visiting.has(n)) { cycle = true; return }
    visiting.add(n)
    for (const r of liveByName.get(n)?.refs ?? []) if (names.has(r)) visit(r)
    visiting.delete(n); seen.add(n); order.push(n)
  }
  for (const n of names) visit(n)
  if (cycle) warnings.push('Some tables point at each other, so the foreign-key checks are switched off for the swap where the database allows it.')
  // A table that was not copied but points at one being replaced would be left pointing at rows that may be gone.
  for (const t of live) {
    if (names.has(t.name)) continue
    const hit = t.refs.filter(r => names.has(r))
    if (hit.length) problems.push(`"${t.name}" is not part of this snapshot but points at ${hit.map(h => `"${h}"`).join(', ')}. Replacing that data could break it, so nothing was changed.`)
  }
  if (!snap.tables.length) problems.push('This snapshot has no tables to restore.')
  return { ok: problems.length === 0, lines, problems, warnings, order }
}

/** Drops staging tables an earlier, interrupted restore left behind. Only tables with our own name prefix are touched. */
export async function cleanupStaging(run: Run): Promise<number> {
  const left = await run(`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'wyber\\_stage\\_%'`)
  for (const t of left) await run(`drop table if exists public.${q(String(t.name))}`)
  return left.length
}

export interface RestoreResult { ok: boolean; message: string; restored: { table: string; rows: number }[] }

/** Puts the snapshot back. Refuses (and changes nothing) if the plan has problems. Staging tables are dropped whatever happens. */
export async function restoreSnapshot(run: Run, snap: Snapshot): Promise<RestoreResult> {
  const plan = await planRestore(run, snap)
  if (!plan.ok) return { ok: false, message: plan.problems[0], restored: [] }
  const live = new Map((await readSchema(run)).map(t => [t.name, t]))
  const byName = new Map(snap.tables.map(t => [t.meta.name, t]))
  const targets = plan.order.map(n => ({ snap: byName.get(n)!, live: live.get(n)! }))
  await cleanupStaging(run).catch(() => 0)
  const id = Math.random().toString(36).slice(2, 8)
  const stage = (i: number) => `wyber_stage_${id}_${i}`
  const created: string[] = []
  try {
    for (let i = 0; i < targets.length; i++) {
      const { snap: s } = targets[i]
      await run(`create unlogged table public.${q(stage(i))} (like ${qt(s.meta.name)})`)
      created.push(stage(i))
      let batch: string[] = [], size = 0
      const flush = async () => {
        if (!batch.length) return
        await run(`insert into public.${q(stage(i))} select * from jsonb_populate_recordset(null::${qt(s.meta.name)}, ${dollarQuote('[' + batch.join(',') + ']')}::jsonb)`)
        batch = []; size = 0
      }
      for (const row of s.rows) { batch.push(row); size += row.length + 1; if (size >= LIMITS.insertChars) await flush() }
      await flush()
      const got = Number((await run(`select count(*)::text as n from public.${q(stage(i))}`))[0]?.n ?? -1)
      if (got !== s.rows.length) return { ok: false, message: `Loading "${s.meta.name}" did not match (${got} of ${s.rows.length} rows). Nothing was changed.`, restored: [] }
    }
    // One statement: all of it happens or none of it.
    const truncate = `truncate ${targets.map(t => qt(t.live.name)).join(', ')};`
    const inserts = targets.map((t, i) => {
      const cols = t.live.columns.filter(c => !c.generated).map(c => q(c.name))
      const override = t.live.columns.some(c => c.identityAlways && !c.generated) ? ' overriding system value' : ''
      return `insert into ${qt(t.live.name)} (${cols.join(', ')})${override} select ${cols.join(', ')} from public.${q(stage(i))};`
    })
    const seqs = targets.flatMap(t => t.live.columns.filter(c => c.hasSeq && !c.generated).map(c =>
      `perform setval(pg_get_serial_sequence(${lit(qt(t.live.name))}, ${lit(c.name)}), coalesce((select max(${q(c.name)}) from ${qt(t.live.name)}), 1), (select max(${q(c.name)}) is not null from ${qt(t.live.name)}));`))
    await run(`do $wyb$ begin
      begin set local session_replication_role = replica; exception when others then null; end;
      ${truncate}
      ${inserts.join('\n      ')}
      ${seqs.join('\n      ')}
    end $wyb$;`)
    const restored: { table: string; rows: number }[] = []
    for (const t of targets) {
      const rows = await countRows(run, t.live.name)
      restored.push({ table: t.live.name, rows })
      if (rows !== t.snap.rows.length) return { ok: false, message: `After restoring, "${t.live.name}" has ${rows} rows but the snapshot has ${t.snap.rows.length}. Check the data.`, restored }
    }
    return { ok: true, message: `Restored ${restored.length} table${restored.length === 1 ? '' : 's'}.`, restored }
  } catch (e) {
    return { ok: false, message: `The restore stopped and the data was left as it was. ${String(e instanceof Error ? e.message : e).slice(0, 200)}`, restored: [] }
  } finally {
    for (const name of created) { try { await run(`drop table if exists public.${q(name)}`) } catch { /* cleaned up by the next restore's name check */ } }
  }
}
