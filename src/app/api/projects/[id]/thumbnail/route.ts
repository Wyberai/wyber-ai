export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { mayActOnProject } from '@/lib/project-access'
import { rateLimit } from '@/lib/rate-limit'
import { POST as bundle } from '@/app/api/web-bundle/route'
import { captureHtml } from '@/lib/screenshot-html'
import { isOurThumb, thumbPath } from '@/lib/project-thumb'

// Takes and saves the picture of a project's home page, used on its dashboard card. Only for people who may open the project.
// A published-site screenshot already on the project is left alone; ours is replaced after an edit.

const BUCKET = 'wyber-assets'
const text = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { content?: unknown }).content === 'string' ? (v as { content: string }).content : '')

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const admin = await createAdminClient()
  if (!(await mayActOnProject(admin, user.id, id))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  if (!rateLimit(`thumb:${user.id}`, 30, 600_000).allowed) return NextResponse.json({ error: 'Too many at once' }, { status: 429 })

  const { data: project } = await admin.from('projects').select('files, project_type, thumbnail_url, updated_at').eq('id', id).single()
  if (!project || project.project_type === 'mobile') return NextResponse.json({ error: 'No web page for this project' }, { status: 404 })
  if (project.thumbnail_url && !isOurThumb(project.thumbnail_url)) return NextResponse.json({ url: project.thumbnail_url })

  const files: Record<string, string> = {}
  for (const [path, value] of Object.entries((project.files ?? {}) as Record<string, unknown>)) {
    const content = text(value)
    if (content && !path.includes('..') && content.length < 400_000) files[path] = content
  }
  if (!Object.keys(files).length) return NextResponse.json({ error: 'Nothing built yet' }, { status: 404 })

  try {
    const res = await bundle(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: `thumb-${id}` }) }))
    const built = await res.json().catch(() => ({})) as { html?: string }
    if (!built.html) return NextResponse.json({ error: 'Could not be built' }, { status: 422 })
    const picture = await captureHtml(built.html)
    if (picture.length < 6_000) return NextResponse.json({ error: 'The page was blank' }, { status: 422 })

    const editedAt = Date.parse(project.updated_at as string) || Date.now()
    const path = thumbPath(id, editedAt)
    const up = await admin.storage.from(BUCKET).upload(path, picture, { contentType: 'image/jpeg', upsert: true })
    if (up.error) return NextResponse.json({ error: 'Could not save the picture' }, { status: 500 })
    const url = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl

    const old = project.thumbnail_url as string | null
    await admin.from('projects').update({ thumbnail_url: url }).eq('id', id)
    if (old && isOurThumb(old)) {
      const oldPath = old.split(`/${BUCKET}/`)[1]?.split('?')[0]
      if (oldPath && oldPath !== path) await admin.storage.from(BUCKET).remove([oldPath]).catch(() => {})
    }
    return NextResponse.json({ url })
  } catch (err) {
    console.error('thumbnail failed', id, String(err).slice(0, 300))
    return NextResponse.json({ error: 'Could not take the picture' }, { status: 500 })
  }
}
