import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { mayActOnProject } from '@/lib/project-access'
import { crashKey, installCrashReports } from '@/lib/crash-reports'

// Switches crash reports on for one phone app: writes the reporting file (with a key made for that project) into the saved project, because the
// phone editor does not save changes made on screen. Free.
export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { projectId } = await req.json().catch(() => ({})) as { projectId?: string }
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const { data: project } = await admin.from('projects').select('project_type, files').eq('id', projectId).single()
  if (project?.project_type !== 'mobile') return NextResponse.json({ error: 'Published websites and web apps already report errors on their own.' }, { status: 400 })
  const key = crashKey(projectId)
  if (!key) return NextResponse.json({ error: 'Crash reports are not configured.' }, { status: 503 })
  const saved = (project.files ?? {}) as Record<string, { content?: string } | string>
  const r = installCrashReports(saved, projectId, key, process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com')
  if (!r.ok) return NextResponse.json({ error: r.reason }, { status: 400 })
  const written = Object.fromEntries(Object.entries(r.written).map(([path, content]) => [path, { path, content, language: 'typescript' }]))
  const { error } = await admin.from('projects').update({ files: { ...saved, ...written }, updated_at: new Date().toISOString() }).eq('id', projectId)
  return error ? NextResponse.json({ error: 'Could not save the change.' }, { status: 500 }) : NextResponse.json({ files: r.written })
}
