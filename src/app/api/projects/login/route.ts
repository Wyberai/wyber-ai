import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { projectRole } from '@/lib/project-access'
import { getAnonConnector, getMgmtToken } from '@/lib/rls-scan-project'
import { runSql } from '@/lib/supabase-management'
import { platformRef } from '@/lib/platform-ref'
import { rateLimit } from '@/lib/rate-limit'
import { loginKitFiles, PROVIDERS, removeLoginKit, type LockMode } from '@/lib/login-kit/install'
import { LOGIN_MARK, LOGIN_SQL } from '@/lib/login-kit/schema'
import type { Extras } from '@/lib/login-kit/extras'

export const maxDuration = 60

// "Add login and database": writes the sign-in screens into the saved project and, when the owner connected Supabase with setup access, makes the
// table too. No AI and no credits. Saving happens here because the phone editor does not save changes made on screen.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })

/** 'created' when the table is ready, 'manual' when the owner has to run the SQL, 'taken' when something else already has the name. */
async function makeTable(token: string | null, ref: string | undefined): Promise<'created' | 'manual' | 'taken'> {
  if (!token || !ref || ref === platformRef()) return 'manual'
  try {
    const rows = (await runSql(token, ref, "select coalesce(obj_description(c.oid, 'pg_class'), '') as mark from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'wyber_saved_data'")) as { mark: string }[]
    if (!Array.isArray(rows)) return 'manual'
    if (rows.length && rows[0].mark !== LOGIN_MARK) return 'taken'
    await runSql(token, ref, `begin;\n${LOGIN_SQL}commit;`)
    return 'created'
  } catch {
    return 'manual'
  }
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; action?: unknown; mode?: unknown; providers?: unknown; extras?: unknown } | null
  const projectId = typeof body?.projectId === 'string' ? body.projectId : ''
  const admin = await createAdminClient()
  const { exists, role } = await projectRole(admin, user.id, projectId)
  if (!projectId || !exists || role !== 'owner') return refuse(404, 'Project not found')
  if (!rateLimit(`project-login:${user.id}`, 20, 600_000).allowed) return refuse(429, 'Too many tries. Wait a few minutes.')
  const { data: project } = await admin.from('projects').select('name, project_type, files').eq('id', projectId).single()
  const saved = (project?.files ?? {}) as Record<string, { content?: string } | string>

  const save = async (written: Record<string, string>, deleted: string[]) => {
    const next: Record<string, unknown> = { ...saved }
    for (const path of deleted) delete next[path]
    for (const [path, content] of Object.entries(written)) next[path] = { path, content, language: /\.css$/.test(path) ? 'css' : /\.json$/.test(path) ? 'json' : /\.sql$/.test(path) ? 'sql' : /\.md$/.test(path) ? 'markdown' : 'typescript' }
    const { error } = await admin.from('projects').update({ files: next, updated_at: new Date().toISOString() }).eq('id', projectId)
    return !error
  }

  if (body?.action === 'remove') {
    const { written, deleted } = removeLoginKit(saved)
    if (!(await save(written, deleted))) return refuse(500, 'Could not save the change.')
    return NextResponse.json({ written, deleted })
  }
  if (body?.action !== 'add') return refuse(400, 'Unknown action')

  const connection = await getAnonConnector(supabase, projectId, user.id)
  if (!connection) return refuse(400, 'Connect your database first.')
  const mode: LockMode = body.mode === 'all' || body.mode === 'button' ? body.mode : 'auto'
  // Extra sign-in buttons are off unless NEXT_PUBLIC_LOGIN_PROVIDERS=on. Left out means "keep what the app has".
  const providers = process.env.NEXT_PUBLIC_LOGIN_PROVIDERS === 'on' && Array.isArray(body.providers) ? PROVIDERS.filter(p => (body.providers as unknown[]).includes(p)) : undefined
  // Phone codes, company sign-on and the robot check are off unless NEXT_PUBLIC_LOGIN_EXTRAS=on.
  const extras = process.env.NEXT_PUBLIC_LOGIN_EXTRAS === 'on' && body.extras && typeof body.extras === 'object' ? (body.extras as Extras) : undefined
  const result = loginKitFiles(saved, { extras, url: connection.url, key: connection.anonKey, name: project?.name || '', projectType: project?.project_type ?? undefined, mode, providers })
  if (!result.ok) return refuse(400, result.reason)
  const table = await makeTable(await getMgmtToken(supabase, projectId, user.id), connection.ref ?? undefined)
  if (table === 'taken') return refuse(409, 'Your database already has a table called wyber_saved_data that WyberAi did not make. Nothing was changed.')
  if (!(await save(result.written, []))) return refuse(500, 'Could not save the change.')
  return NextResponse.json({ written: result.written, deleted: [], table, lock: result.lock, phone: result.phone, ref: connection.ref, sql: LOGIN_SQL })
}
