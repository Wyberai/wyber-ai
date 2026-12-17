import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { mayActOnProject } from '@/lib/project-access'
import { scanForExposedSecrets, secretBlockedMessage } from '@/lib/security-scan'
import { cachedImageUrl } from '@/lib/generate-image-persist'
import { extractImageDirectives, replaceTokenInFiles } from '@/lib/image-directives'
import { TEST_BUCKET, testKey, testPath, testUrl } from '@/lib/test-link'

// POST makes (or refreshes) the private test copy of a project; DELETE takes it down. The published app is not touched.
export const maxDuration = 90

async function authorise(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return { fail: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const { projectId } = await req.json().catch(() => ({ projectId: '' })) as { projectId?: string }
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return { fail: NextResponse.json({ error: 'Project not found' }, { status: 404 }) }
  const key = testKey(projectId)
  if (!key) return { fail: NextResponse.json({ error: 'Test links are not configured.' }, { status: 503 }) }
  return { user, admin, projectId, key }
}

export async function POST(req: NextRequest) {
  const a = await authorise(req)
  if (a.fail) return a.fail
  if (!(await rateLimitDb(`test-link:${a.user.id}`, 20, 3_600_000)).allowed) return NextResponse.json({ error: 'Too many test copies for now.' }, { status: 429 })
  const { data: project } = await a.admin.from('projects').select('files, project_type').eq('id', a.projectId).single()
  let files = (project?.files ?? {}) as Record<string, { content?: string } | string>
  if (project?.project_type === 'mobile') return NextResponse.json({ error: 'Mobile apps already have a phone preview link.' }, { status: 400 })
  const secrets = scanForExposedSecrets(files)
  if (!secrets.ok) return NextResponse.json({ error: secretBlockedMessage('Test link', secrets.findings) }, { status: 400 })
  // The photos the preview already made. Without this the shared copy shows flat colour blocks.
  for (const d of extractImageDirectives(files)) {
    const url = await cachedImageUrl(a.admin, d.prompt, d.ratio, a.projectId)
    if (url) files = replaceTokenInFiles(files, d.token, url)
  }
  const { POST: bundle } = await import('@/app/api/web-bundle/route')
  const built = await (await bundle(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: a.projectId }) }))).json() as { html?: string; error?: string }
  if (!built.html) return NextResponse.json({ error: 'The app does not build yet, so there is nothing to share.' }, { status: 422 })
  const { error } = await a.admin.storage.from(TEST_BUCKET).upload(testPath(a.projectId, a.key), built.html, { contentType: 'text/html', upsert: true, cacheControl: '0' })
  if (error) return NextResponse.json({ error: 'Could not save the test copy.' }, { status: 500 })
  return NextResponse.json({ url: testUrl(process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com', a.projectId, a.key) })
}

/** The address of the copy that is up now, so the panel still shows it after a reload. */
export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const key = testKey(projectId)
  if (!key) return NextResponse.json({ url: null })
  const path = testPath(projectId, key)
  const slash = path.lastIndexOf('/')
  const { data, error } = await admin.storage.from(TEST_BUCKET).list(path.slice(0, slash))
  const up = !error && Boolean(data?.some(f => f.name === path.slice(slash + 1)))
  return NextResponse.json({ url: up ? testUrl(process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com', projectId, key) : null })
}

export async function DELETE(req: NextRequest) {
  const a = await authorise(req)
  if (a.fail) return a.fail
  const { error } = await a.admin.storage.from(TEST_BUCKET).remove([testPath(a.projectId, a.key)])
  if (error) return NextResponse.json({ error: 'Could not take it down.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
