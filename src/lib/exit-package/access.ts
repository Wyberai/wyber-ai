import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getProjectSupabase } from '@/lib/mcp/project-db'
import { platformRef } from '@/lib/platform-ref'
import { runSql } from '@/lib/supabase-management'
import { sqlDb, type Db } from './db'

/** The owner's own database for a project, or the answer to send back. Owner only: this is everything their customers entered. */
export async function ownerDb(projectId: string): Promise<{ db: Db } | { response: NextResponse }> {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const { data: project } = projectId ? await (await createAdminClient()).from('projects').select('user_id').eq('id', projectId).maybeSingle() : { data: null }
  if (!project || project.user_id !== user.id) return { response: NextResponse.json({ error: 'Project not found' }, { status: 404 }) }
  const conn = await getProjectSupabase(user.id, projectId)
  if (!conn) return { response: NextResponse.json({ error: 'Connect your database with the Connect button first. A pasted key is not enough to read every table.' }, { status: 409 }) }
  const platform = platformRef()
  if (platform && conn.ref === platform) return { response: NextResponse.json({ error: 'That project cannot be modified.' }, { status: 403 }) }
  return { db: sqlDb(q => runSql(conn.token, conn.ref, q)) }
}
