import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { projectRole } from '@/lib/project-access'
import { rateLimit } from '@/lib/rate-limit'
import { APP_CLOUD_KEY, appCloudPath, appCloudReady, usesAppCloud } from '@/lib/app-cloud/config'
import { appCloudClient } from '@/lib/app-cloud/store'
import { appCloudKitFiles, removeLoginKit } from '@/lib/login-kit/install'

// The owner's side of the built-in database: put it in their app, take it out, and say who else may sign in.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
type Saved = Record<string, { content?: string } | string>

async function ownProject(projectId: string) {
  if (!appCloudReady()) return { no: refuse(404, 'Not found') }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { no: refuse(401, 'Sign in first') }
  const admin = await createAdminClient()
  const { exists, role } = await projectRole(admin, user.id, projectId)
  if (!projectId || !exists || role !== 'owner') return { no: refuse(404, 'Project not found') }
  if (!rateLimit(`project-app-cloud:${user.id}`, 60, 600_000).allowed) return { no: refuse(429, 'Too many tries. Wait a few minutes.') }
  const { data: project } = await admin.from('projects').select('name, project_type, files').eq('id', projectId).single()
  return { admin, project, files: (project?.files ?? {}) as Saved, email: (user.email ?? '').toLowerCase() }
}

async function members(projectId: string): Promise<string[]> {
  const { data, error } = await appCloudClient().from('app_members').select('email').eq('project_id', projectId).order('email')
  if (error) throw new Error(error.message)
  return data.map(r => r.email)
}

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const own = await ownProject(projectId)
  if (own.no) return own.no
  return NextResponse.json({ on: usesAppCloud(own.files, projectId), owner: own.email, members: await members(projectId) })
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; action?: unknown; email?: unknown } | null
  const projectId = typeof body?.projectId === 'string' ? body.projectId : ''
  const own = await ownProject(projectId)
  if (own.no) return own.no
  const { admin, project, files } = own

  if (body?.action === 'add-person' || body?.action === 'remove-person') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return refuse(400, 'Enter an email address.')
    const db = appCloudClient()
    if (body.action === 'add-person') {
      const list = await members(projectId)
      if (list.length >= 25 && !list.includes(email)) return refuse(400, 'An app can have up to 25 people.')
      const { error } = await db.from('app_members').upsert({ project_id: projectId, email })
      if (error) throw new Error(error.message)
    } else {
      for (const table of ['app_members', 'app_codes', 'app_sessions']) {
        const { error } = await db.from(table).delete().eq('project_id', projectId).eq('email', email)
        if (error) throw new Error(error.message)
      }
    }
    return NextResponse.json({ members: await members(projectId) })
  }

  const save = async (written: Record<string, string>, deleted: string[]) => {
    const next: Record<string, unknown> = { ...files }
    for (const path of deleted) delete next[path]
    for (const [path, content] of Object.entries(written)) next[path] = { path, content, language: /\.css$/.test(path) ? 'css' : /\.json$/.test(path) ? 'json' : /\.md$/.test(path) ? 'markdown' : 'typescript' }
    const { error } = await admin.from('projects').update({ files: next, updated_at: new Date().toISOString() }).eq('id', projectId)
    return !error
  }

  // Records stay in the database when it is taken out, so putting it back finds them again.
  if (body?.action === 'remove') {
    const { written, deleted } = removeLoginKit(files)
    if (!(await save(written, deleted))) return refuse(500, 'Could not save the change.')
    return NextResponse.json({ written, deleted })
  }
  if (body?.action !== 'add') return refuse(400, 'Unknown action')
  const result = appCloudKitFiles(files, { url: `${req.nextUrl.origin}${appCloudPath(projectId)}`, key: APP_CLOUD_KEY, name: project?.name || '', projectType: project?.project_type ?? undefined })
  if (!result.ok) return refuse(400, result.reason)
  if (!(await save(result.written, []))) return refuse(500, 'Could not save the change.')
  return NextResponse.json({ written: result.written, deleted: [] })
}
