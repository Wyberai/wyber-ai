// The owner runs the agent test on their own published site: an outside assistant is acted out against the public addresses and a
// step-by-step report comes back. Nothing is sent to anyone (tool calls are made in test mode).
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { runBench, benchToText, type Fetcher } from '@/lib/agent-ready/bench'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SITE = /^https:\/\/wyberai\.com\/app\/[a-z0-9-]+\/?$/i

// Only our own published addresses are ever fetched, with a time limit and a size limit.
const fetcher: Fetcher = async (url, init) => {
  if (!url.startsWith('https://wyberai.com/')) throw new Error('Only addresses on wyberai.com are tested.')
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), redirect: 'follow', cache: 'no-store' })
  return { status: res.status, headers: res.headers, text: async () => (await res.text()).slice(0, 400_000) }
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as { projectId?: unknown }
  const projectId = String(body.projectId ?? '')
  if (!UUID.test(projectId)) return NextResponse.json({ error: 'Missing project.' }, { status: 400 })

  const { data: project } = await (await createServiceClient()).from('projects').select('id, user_id, published_url, is_public').eq('id', projectId).maybeSingle()
  // Not found and not yours look the same.
  if (!project || project.user_id !== user.id) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  if (!project.is_public || !project.published_url || !SITE.test(project.published_url)) return NextResponse.json({ error: 'Publish the site first, then run the test.' }, { status: 409 })

  if (!(await rateLimitDb(`agent-test:${user.id}`, 6, 60_000)).allowed) return NextResponse.json({ error: 'Too many tests. Try again in a minute.' }, { status: 429 })

  try {
    const report = await runBench({ base: project.published_url, fetcher })
    return NextResponse.json({ report, text: benchToText(report) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[agent-test]', e)
    return NextResponse.json({ error: 'The test could not be run.' }, { status: 500 })
  }
}
