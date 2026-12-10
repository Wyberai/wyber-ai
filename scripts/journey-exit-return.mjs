// Journey 5, EXIT AND RETURN: a business can leave with everything and come back to it, and coming back never overwrites.
// It uses a scratch table of its own (wyber_journey_roundtrip) in the test account's connected Supabase, and leaves it empty.
//   out    the records are read back exactly, and the app download is a real ZIP
//   back   an emptied table gets its records again, and reads the same as before
//   safe   a second restore into a table that has records changes nothing
// Takes a fetch so a test can run it against a stand-in server.

const TABLE = 'wyber_journey_roundtrip'
const SEED = [{ id: 1, note: 'alpha' }, { id: 2, note: 'beta' }, { id: 3, note: 'gamma' }]
const same = (a, b) => JSON.stringify([...a].sort((x, y) => x.id - y.id)) === JSON.stringify([...b].sort((x, y) => x.id - y.id))

/** The calls both journeys make to the site and to the scratch table. */
export function scratchApi({ base, cookie, projectId, fetchImpl = fetch }) {
  const call = (path, init = {}) => fetchImpl(base + path, { ...init, headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(init.headers || {}) } })
  const json = async res => res.json().catch(() => ({}))
  const sql = async q => {
    const res = await call('/api/connectors/supabase/apply-schema', { method: 'POST', body: JSON.stringify({ projectId, sql: q }) })
    const out = await json(res)
    if (!res.ok || !out.applied) throw new Error(`the setup SQL did not run (${out.reason || out.error || res.status})`)
  }
  const setup = () => sql(`create table if not exists public.${TABLE} (id int primary key, note text); alter table public.${TABLE} enable row level security`)
  const emptyIt = () => sql(`delete from public.${TABLE} where id >= 0`)
  const seed = () => sql(`insert into public.${TABLE} (id, note) values (1, 'alpha'), (2, 'beta'), (3, 'gamma')`)
  const readTable = async () => {
    const list = await call(`/api/connectors/supabase/export-data?projectId=${encodeURIComponent(projectId)}`)
    const tables = await json(list)
    if (!list.ok) return { blocked: list.status, error: tables.error }
    if (!tables.tables?.some(t => t.name === TABLE)) throw new Error('the copy does not list the scratch table')
    const page = await call(`/api/connectors/supabase/export-data?projectId=${encodeURIComponent(projectId)}&table=${TABLE}&offset=0`)
    const body = await json(page)
    if (!page.ok || !Array.isArray(body.rows)) throw new Error('the records could not be read page by page')
    return { rows: body.rows }
  }
  const restore = async body => { const res = await call('/api/connectors/supabase/restore-data', { method: 'POST', body: JSON.stringify({ projectId, ...body }) }); return { ok: res.ok, ...(await json(res)) } }
  return { call, json, sql, setup, emptyIt, seed, readTable, restore }
}
export { TABLE, SEED, same }

export async function runExitReturn(opts) {
  const { call, sql, setup, emptyIt, seed, readTable, restore } = scratchApi(opts)
  const projectId = opts.projectId
  const problems = []
  const said = []
  try {
    await setup()
    await emptyIt()
    await seed()

    // OUT
    const first = await readTable()
    if (first.blocked) return { status: 'SKIP', note: `the test project is not ready (status ${first.blocked}${first.error ? ': ' + first.error : ''}). It needs the Connect button, not a pasted key.` }
    if (!same(first.rows, SEED)) problems.push('out: the records read back are not the records that were saved')
    else said.push('records read back exactly')
    const zip = await call('/api/export', { method: 'POST', body: JSON.stringify({ projectId, format: 'zip' }) })
    const bytes = Buffer.from(await zip.arrayBuffer())
    if (!zip.ok || bytes.subarray(0, 2).toString() !== 'PK') problems.push('out: the app download is not a ZIP')
    else if (!bytes.includes(Buffer.from('WYBER_EXPORT.md'))) problems.push('out: the app download has no WYBER_EXPORT.md')
    else said.push('app download is a ZIP')

    // BACK
    await emptyIt()
    const plan = await restore({ action: 'plan', tables: [{ table: TABLE, rows: first.rows.length }] })
    if (plan.plan?.[0]?.state !== 'ready') problems.push(`back: an emptied table should be ready, it said ${plan.plan?.[0]?.state ?? 'nothing'}`)
    const put = await restore({ action: 'insert', table: TABLE, rows: first.rows, first: true })
    if (put.added !== first.rows.length) problems.push(`back: expected ${first.rows.length} records added, got ${put.added ?? JSON.stringify(put.problem || put.skipped || put.error || 'nothing')}`)
    const second = await readTable()
    if (!second.rows || !same(second.rows, first.rows)) problems.push('back: after restoring, the records are not the same as before')
    else said.push('restored records match')

    // SAFE
    const again = await restore({ action: 'insert', table: TABLE, rows: [{ id: 1, note: 'OVERWRITTEN' }], first: true })
    const after = await readTable()
    if (again.skipped !== 'has-rows') problems.push('safe: a second restore into a table with records was not refused')
    if (!after.rows || !same(after.rows, first.rows)) problems.push('safe: restoring again changed the records that were there')
    else if (again.skipped === 'has-rows') said.push('a second restore left everything alone')
    const planAgain = await restore({ action: 'plan', tables: [{ table: TABLE, rows: 3 }] })
    if (planAgain.plan?.[0]?.state !== 'has-rows') problems.push('safe: the plan did not say the table already has records')
  } catch (e) {
    problems.push(String(e.message || e).slice(0, 200))
  } finally {
    try { await emptyIt() } catch { /* the scratch table stays; the next run empties it first */ }
  }
  return problems.length ? { status: 'FAIL', note: problems.join('; ') } : { status: 'PASS', note: said.join(', ') }
}
