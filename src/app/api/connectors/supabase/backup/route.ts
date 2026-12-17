import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { getProjectSupabase } from '@/lib/mcp/project-db'
import { runSql } from '@/lib/supabase-management'
import { backupRows } from '@/lib/db-backup'

// The owner downloads a copy of the rows in their connected database. Owner only, not teammates: it is everything their customers entered.
export const maxDuration = 120

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const { data: project } = projectId ? await (await createAdminClient()).from('projects').select('user_id').eq('id', projectId).maybeSingle() : { data: null }
  if (!project || project.user_id !== user.id) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  if (!(await rateLimitDb(`db-backup:${user.id}`, 6, 3_600_000)).allowed) return NextResponse.json({ error: 'Too many backups for now. Try again later.' }, { status: 429 })
  const conn = await getProjectSupabase(user.id, projectId)
  if (!conn) return NextResponse.json({ error: 'Connect your database with the Connect button first. A pasted key is not enough to read every table.' }, { status: 409 })
  try {
    const backup = await backupRows(q => runSql(conn.token, conn.ref, q))
    return new NextResponse(JSON.stringify(backup, null, 2), {
      headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="database-backup-${backup.takenAt.slice(0, 10)}.json"`, 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    console.error('[db-backup]', e)
    return NextResponse.json({ error: 'Your database could not be read. Check that it is not paused, then try again.' }, { status: 502 })
  }
}
