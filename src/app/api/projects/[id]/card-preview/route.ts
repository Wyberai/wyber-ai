export const runtime = 'nodejs'
export const maxDuration = 30

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { mayActOnProject } from '@/lib/project-access'
import { rateLimit } from '@/lib/rate-limit'
import { POST as bundle } from '@/app/api/web-bundle/route'

// The home page of one project, built the way the editor's preview is, so the dashboard can show it on the project's card.
// Only for people who may open the project. Phone projects have no web page to show.

const text = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { content?: unknown }).content === 'string' ? (v as { content: string }).content : '')

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const admin = await createAdminClient()
  if (!(await mayActOnProject(admin, user.id, id))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  if (!rateLimit(`card-preview:${user.id}`, 60, 60_000).allowed) return NextResponse.json({ error: 'Too many at once' }, { status: 429 })

  const { data: project } = await admin.from('projects').select('files, project_type').eq('id', id).single()
  if (!project || project.project_type === 'mobile') return NextResponse.json({ error: 'No web page for this project' }, { status: 404 })
  const files: Record<string, string> = {}
  for (const [path, value] of Object.entries((project.files ?? {}) as Record<string, unknown>)) {
    const content = text(value)
    if (content && !path.includes('..') && content.length < 400_000) files[path] = content
  }
  if (!Object.keys(files).length) return NextResponse.json({ error: 'Nothing built yet' }, { status: 404 })

  const res = await bundle(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: `card-${id}` }) }))
  const built = await res.json().catch(() => ({})) as { html?: string; error?: string }
  if (!built.html) return NextResponse.json({ error: built.error || 'Could not be shown' }, { status: 422 })
  return NextResponse.json({ html: built.html }, { headers: { 'Cache-Control': 'private, max-age=300' } })
}
