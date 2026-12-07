import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { mayActOnProject } from '@/lib/project-access'
import { crashKey, installCrashReports } from '@/lib/crash-reports'

// The files that switch crash reports on for one phone app. The key inside is made here for that project. Free.
export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { projectId, files } = await req.json().catch(() => ({})) as { projectId?: string; files?: Record<string, { content?: string } | string> }
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const { data: project } = await admin.from('projects').select('project_type').eq('id', projectId).single()
  if (project?.project_type !== 'mobile') return NextResponse.json({ error: 'Published websites and web apps already report errors on their own.' }, { status: 400 })
  const key = crashKey(projectId)
  if (!key) return NextResponse.json({ error: 'Crash reports are not configured.' }, { status: 503 })
  const r = installCrashReports(files ?? {}, projectId, key, process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com')
  return r.ok ? NextResponse.json({ files: r.written }) : NextResponse.json({ error: r.reason }, { status: 400 })
}
