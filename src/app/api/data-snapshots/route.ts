import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { projectRole } from '@/lib/project-access'
import { rateLimit } from '@/lib/rate-limit'
import { getProjectSupabase } from '@/lib/mcp/project-db'
import { getPitrEnabled, runSql, supabaseMessage } from '@/lib/supabase-management'
import { planRestore, restoreSnapshot, takeSnapshot, type Run } from '@/lib/data-snapshot/engine'
import { readSettings, writeSettings } from '@/lib/data-snapshot/auto'
import { deleteSnapshot, listSnapshots, loadSnapshot, saveSnapshot, validId, type StorageLike } from '@/lib/data-snapshot/store'

// Data snapshots of the project's own Supabase database: list, take, preview a restore, restore, delete.
// Owner only (restoring replaces data). No credits are charged. Every restore first saves a "before restore" snapshot of the current
// data and goes ahead only if that worked and covered every table being replaced.
export const maxDuration = 300

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NO_STORE = { 'Cache-Control': 'no-store' }
const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: NO_STORE })

async function access(projectId: string): Promise<{ error: NextResponse } | { userId: string; token: string | null; ref: string | null; storage: StorageLike }> {
  if (!UUID.test(projectId)) return { error: fail('That project was not found.', 404) }
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { error: fail('Sign in to continue.', 401) }
  const db = createServiceClient()
  const { exists, role } = await projectRole(db, user.id, projectId)
  if (!exists) return { error: fail('That project was not found.', 404) }
  if (role !== 'owner') return { error: fail('Only the owner of a project can take or restore data snapshots.', 403) }
  const conn = await getProjectSupabase(user.id, projectId)
  return { userId: user.id, token: conn?.token ?? null, ref: conn?.ref ?? null, storage: db.storage as unknown as StorageLike }
}

const runner = (token: string, ref: string): Run => async sql => {
  const r = await runSql(token, ref, sql)
  return Array.isArray(r) ? (r as Record<string, unknown>[]) : []
}

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const a = await access(projectId)
  if ('error' in a) return a.error
  const snapshots = await listSnapshots(a.storage, projectId).catch(() => [])
  const pitr = a.token && a.ref ? await getPitrEnabled(a.token, a.ref) : null
  const { daily } = await readSettings(a.storage, projectId).catch(() => ({ daily: false }))
  return NextResponse.json({ ok: true, connected: !!(a.token && a.ref), ref: a.ref, pitr, daily, snapshots }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { projectId?: string; action?: string; snapshotId?: string; label?: string; confirm?: boolean; enabled?: boolean }
  const a = await access(String(body.projectId ?? ''))
  if ('error' in a) return a.error
  const projectId = String(body.projectId)
  if (!rateLimit(`data-snapshots:${a.userId}`, 30, 3_600_000).allowed) return fail('That is a lot of snapshot actions in an hour. Try again in a little while.', 429)
  const action = body.action

  if (action === 'daily') {
    if (typeof body.enabled !== 'boolean') return fail('Say whether to turn it on or off.')
    return NextResponse.json({ ok: await writeSettings(a.storage, projectId, { daily: body.enabled }), daily: body.enabled }, { headers: NO_STORE })
  }

  if (action === 'delete') {
    const id = String(body.snapshotId ?? '')
    if (!validId(id)) return fail('That snapshot was not found.', 404)
    return NextResponse.json({ ok: await deleteSnapshot(a.storage, projectId, id) }, { headers: NO_STORE })
  }

  if (!a.token || !a.ref) return fail('This project is not connected to a Supabase database yet. Connect one first.')
  const run = runner(a.token, a.ref)

  try {
    if (action === 'create') {
      const snap = await takeSnapshot(run, { label: String(body.label ?? '').slice(0, 80), reason: 'manual' })
      const info = await saveSnapshot(a.storage, projectId, snap)
      return NextResponse.json({ ok: true, snapshot: info, skipped: snap.skipped }, { headers: NO_STORE })
    }

    const id = String(body.snapshotId ?? '')
    if (action === 'plan' || action === 'restore') {
      if (!validId(id)) return fail('That snapshot was not found.', 404)
      const snap = await loadSnapshot(a.storage, projectId, id)
      if (!snap) return fail('That snapshot could not be read. It may have been removed.', 404)
      const plan = await planRestore(run, snap)
      if (action === 'plan') return NextResponse.json({ ok: true, plan, takenAt: snap.createdAt, label: snap.label, skipped: snap.skipped }, { headers: NO_STORE })
      if (body.confirm !== true) return fail('Confirm the restore to go ahead.')
      if (!plan.ok) return fail(plan.problems[0])

      // The way back: the data as it is right now. If it cannot be saved in full, nothing is replaced.
      const current = await takeSnapshot(run, { label: 'Before restoring ' + (snap.label || id), reason: 'before-restore' })
      const replacing = new Set(plan.lines.filter(l => l.action === 'replace').map(l => l.table))
      const unsaved = current.skipped.filter(s => replacing.has(s.name))
      if (unsaved.length) return fail(`Your current data in "${unsaved[0].name}" is too large to save first, so nothing was changed.`)
      const safety = await saveSnapshot(a.storage, projectId, current)
      const result = await restoreSnapshot(run, snap)
      return NextResponse.json({ ok: result.ok, message: result.message, restored: result.restored, safetySnapshotId: safety.id }, { status: result.ok ? 200 : 500, headers: NO_STORE })
    }
    return fail('Unknown action.')
  } catch (e) {
    console.error('[data-snapshots]', action, String(e).slice(0, 300))
    return fail(supabaseMessage(e), 502)
  }
}
