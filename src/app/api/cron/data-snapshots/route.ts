import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { getProjectSupabase } from '@/lib/mcp/project-db'
import { runSql } from '@/lib/supabase-management'
import { takeSnapshot, type Run } from '@/lib/data-snapshot/engine'
import { saveSnapshot, BUCKET, type StorageLike } from '@/lib/data-snapshot/store'
import { dueForDaily, readSettings } from '@/lib/data-snapshot/auto'

// Daily at 02:30 UTC (vercel.json). Takes a snapshot for every project whose owner switched on "take one automatically every day"
// (the switch lives beside the snapshots in storage), when its newest snapshot is more than 22 hours old. At most 15 a run; the rest
// wait for the next one. ?dry=1 lists who would get one and takes nothing.
export const maxDuration = 300

const MAX_PER_RUN = 15
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  const db = createServiceClient()
  const storage = db.storage as unknown as StorageLike
  const { data: folders } = await db.storage.from(BUCKET).list('', { limit: 500 })
  const ids = (folders ?? []).map(f => f.name).filter(n => UUID.test(n))

  const report = { checked: 0, due: [] as string[], taken: [] as string[], failed: [] as { id: string; reason: string }[] }
  for (const projectId of ids) {
    if (report.taken.length + report.failed.length >= MAX_PER_RUN) break
    report.checked++
    if (!(await readSettings(storage, projectId)).daily) continue
    if (!(await dueForDaily(storage, projectId))) continue
    report.due.push(projectId)
    if (dry) continue
    try {
      const { data: project } = await db.from('projects').select('user_id').eq('id', projectId).maybeSingle()
      const conn = project?.user_id ? await getProjectSupabase(project.user_id, projectId) : null
      if (!conn) { report.failed.push({ id: projectId, reason: 'not connected' }); continue }
      const run: Run = async sql => { const r = await runSql(conn.token, conn.ref, sql); return Array.isArray(r) ? (r as Record<string, unknown>[]) : [] }
      await saveSnapshot(storage, projectId, await takeSnapshot(run, { label: 'Daily', reason: 'daily' }))
      report.taken.push(projectId)
    } catch (e) { report.failed.push({ id: projectId, reason: String(e).slice(0, 120) }) }
  }
  return NextResponse.json({ ok: true, dry, ...report })
}
