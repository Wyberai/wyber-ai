// The two screens' work, in the browser: copy everything out into one ZIP, and put the rows from such a ZIP back. The browser does the
// paging so a large business never has to fit in one response.

import { addBusiness, buildManifest, isBusinessZip, needsFromEnvExample, readManifest, readTable, type Manifest } from './package'
import { BATCH, type PlanLine } from './restore'

export type Progress = (message: string) => void
const MAX_BODY = 2_500_000

async function json<T>(res: Response): Promise<T & { error?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string }
}

/** The code ZIP plus the rows, as one file. Throws a plain sentence when something cannot be read. */
export async function takeWithMe(projectId: string, projectName: string, progress: Progress = () => {}): Promise<{ blob: Blob; manifest: Manifest }> {
  progress('Copying your app')
  const codeRes = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, format: 'zip' }) })
  if (!codeRes.ok) throw new Error((await json<object>(codeRes)).error ?? 'Your app could not be copied.')
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await codeRes.arrayBuffer())

  progress('Reading your database')
  const listRes = await fetch(`/api/connectors/supabase/export-data?projectId=${encodeURIComponent(projectId)}`)
  const list = await json<{ tables?: { name: string; rows: number }[] }>(listRes)
  if (!listRes.ok || !list.tables) throw new Error(list.error ?? 'Your database could not be read.')

  const data: Record<string, unknown[]> = {}
  for (const t of list.tables) {
    const rows: unknown[] = []
    for (let offset = 0; offset < t.rows; ) {
      progress(`Copying ${t.name} (${Math.min(offset, t.rows)} of ${t.rows})`)
      const res = await fetch(`/api/connectors/supabase/export-data?projectId=${encodeURIComponent(projectId)}&table=${encodeURIComponent(t.name)}&offset=${offset}`)
      const page = await json<{ rows?: unknown[]; next?: number }>(res)
      if (!res.ok || !page.rows) throw new Error(page.error ?? `The table ${t.name} could not be read.`)
      if (!page.rows.length) break
      rows.push(...page.rows)
      offset = page.next ?? offset + page.rows.length
    }
    data[t.name] = rows
  }

  const env = zip.file('.env.example')
  const manifest = buildManifest(projectName, list.tables.map(t => ({ name: t.name, rows: data[t.name].length })), needsFromEnvExample(env ? await env.async('string') : undefined))
  addBusiness(zip, manifest, data)
  progress('Packing it up')
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), manifest }
}

export interface BringBackReport { table: string; wanted: number; added: number; note?: string }

/** Reads a package and adds its rows to empty tables in the connected database. Never changes a table that already has rows. */
export async function bringBack(projectId: string, file: File, progress: Progress = () => {}): Promise<{ reports: BringBackReport[]; manifest: Manifest }> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file).catch(() => null)
  if (!zip || !isBusinessZip(zip)) throw new Error('That file is not a WyberAi business copy. Choose the ZIP made by "Take my business with me".')
  const manifest = await readManifest(zip)
  if (!manifest) throw new Error('This copy cannot be read. It may be damaged.')

  progress('Checking your database')
  const planRes = await fetch('/api/connectors/supabase/restore-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, action: 'plan', tables: manifest.tables.map(t => ({ table: t.name, rows: t.rows })) }) })
  const planned = await json<{ plan?: PlanLine[] }>(planRes)
  if (!planRes.ok || !planned.plan) throw new Error(planned.error ?? 'Your database could not be checked.')

  const reports: BringBackReport[] = []
  for (const line of planned.plan) {
    if (line.state === 'no-rows') continue
    if (line.state === 'no-table') { reports.push({ table: line.table, wanted: line.rows, added: 0, note: 'This table does not exist yet. Run the app\'s database setup (supabase/schema.sql), then try again.' }); continue }
    if (line.state === 'has-rows') { reports.push({ table: line.table, wanted: line.rows, added: 0, note: 'Already has records, so it was left alone.' }); continue }
    const rows = await readTable(zip, line.table)
    if (!rows) { reports.push({ table: line.table, wanted: line.rows, added: 0, note: 'The rows are missing from this file.' }); continue }
    let added = 0, note: string | undefined, first = true
    for (let i = 0; i < rows.length && !note; ) {
      // A batch is at most BATCH rows and at most MAX_BODY bytes, so one request is never too large.
      let end = Math.min(rows.length, i + BATCH)
      while (end - i > 1 && JSON.stringify(rows.slice(i, end)).length > MAX_BODY) end = i + Math.floor((end - i) / 2)
      progress(`Adding ${line.table} (${added} of ${rows.length})`)
      const res = await fetch('/api/connectors/supabase/restore-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, action: 'insert', table: line.table, rows: rows.slice(i, end), first }) })
      const out = await json<{ added?: number; skipped?: string; problem?: string }>(res)
      if (!res.ok) { note = out.error ?? 'The database could not be reached.'; break }
      if (out.skipped) { note = out.skipped === 'has-rows' ? 'Already has records, so it was left alone.' : 'This table does not exist yet.'; break }
      if (out.problem) { note = out.problem; break }
      added += out.added ?? 0; i = end; first = false
    }
    reports.push({ table: line.table, wanted: line.rows, added, note })
  }
  return { reports, manifest }
}
