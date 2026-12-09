import { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { previewMessagePage, webPreviewPage } from '@/lib/agency/preview-page'
import { TEST_BUCKET, isProjectId, testPath, validTestKey } from '@/lib/test-link'

// A private test copy. The app runs in the same isolated frame as published apps, so it cannot touch a visitor's WyberAi sign-in.
export const dynamic = 'force-dynamic'

const page = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store, max-age=0', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' } })
const gone = () => page(previewMessagePage('This test link is not available', 'It may have been taken down. Ask whoever sent it for a new one.'), 404)

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await params
  if (!isProjectId(id) || !validTestKey(id, key)) return gone()
  const db = createServiceClient()
  // The store keeps serving a removed file from its cache, so ask its list (which is not cached) whether the copy still exists.
  // Found on live on 7 Dec: "Take it down" left the link open.
  const { data: listed } = await db.storage.from(TEST_BUCKET).list(`test-links/${id}`, { limit: 5 })
  if (!listed?.some(f => f.name === `${key}.html`)) return gone()
  const { data: file } = await db.storage.from(TEST_BUCKET).download(testPath(id, key))
  if (!file) return gone()
  const { data: project } = await db.from('projects').select('name').eq('id', id).maybeSingle()
  return page(webPreviewPage({ name: project?.name, business: null, builtAt: null, inner: await file.text() }))
}
