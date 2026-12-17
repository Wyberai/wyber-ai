import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { mayActOnProject } from '@/lib/project-access'
import { autoCheckEnabled, checkBuild, MAX_CHECK_BYTES, type Bundle } from '@/lib/build-check'
import { headlessBrowse } from '@/lib/dev-actions/headless'

// Runs after a build in the editor (components/editor/AutoCheckBanner). Off unless NEXT_PUBLIC_AUTO_CHECK=on.
export const maxDuration = 120

const bundle: Bundle = async files => {
  const { POST } = await import('@/app/api/web-bundle/route')
  const res = await POST(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'build-check' }) }))
  return res.json()
}

export async function POST(req: NextRequest) {
  if (!autoCheckEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await rateLimitDb(`build-check:${user.id}`, 20, 3_600_000)).allowed) return NextResponse.json({ error: 'Too many checks for now.' }, { status: 429 })

  const raw = await req.text()
  if (raw.length > MAX_CHECK_BYTES) return NextResponse.json({ error: 'Too large to check.' }, { status: 413 })
  let body: { projectId?: unknown; files?: unknown }
  try { body = JSON.parse(raw) } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const projectId = String(body.projectId ?? '')
  if (!projectId || !(await mayActOnProject(await createAdminClient(), user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  const files: Record<string, string> = {}
  for (const [path, v] of Object.entries((body.files ?? {}) as Record<string, unknown>)) {
    const content = typeof v === 'string' ? v : (v as { content?: unknown })?.content
    if (typeof content === 'string') files[path] = content
  }
  if (!Object.keys(files).length) return NextResponse.json({ error: 'Nothing to check.' }, { status: 400 })

  try {
    return NextResponse.json(await checkBuild(files, bundle, headlessBrowse))
  } catch (e) {
    console.error('[build-check]', e)
    return NextResponse.json({ error: 'The check could not run.' }, { status: 502 })
  }
}
