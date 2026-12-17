import { openToken } from '@/lib/github/token'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { learnFromProjects } from '@/lib/memory/learn'
import { MAX_REPOS, studyRepos } from '@/lib/memory/github-study'
import { listUserRepos } from '@/lib/github/client'
import { rateLimit } from '@/lib/rate-limit'

// Notes about how someone builds, from their own GitHub repositories. Uses the connection they already made. Reads file
// names and package.json only. Nothing is saved here.

async function myToken(): Promise<{ userId: string; token: string | null } | null> {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return null
  // The caller's own connection only.
  const { data } = await createServiceClient().from('github_connections').select('access_token').eq('user_id', user.id).maybeSingle()
  return { userId: user.id, token: data?.access_token ? openToken(data.access_token) : null }
}

export async function GET() {
  const me = await myToken()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!me.token) return NextResponse.json({ connected: false, repos: [] })
  try {
    return NextResponse.json({ connected: true, repos: (await listUserRepos(me.token)).map(r => ({ id: r.full_name, name: r.full_name })) })
  } catch {
    return NextResponse.json({ error: 'GitHub did not accept the saved connection. Connect GitHub again.' }, { status: 502 })
  }
}

export async function POST(req: NextRequest) {
  const me = await myToken()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!me.token) return NextResponse.json({ error: 'Connect GitHub first.' }, { status: 400 })
  if (!rateLimit(`learn-github:${me.userId}`, 10, 600_000).allowed) return NextResponse.json({ error: 'Too many tries. Wait a few minutes.' }, { status: 429 })
  const body = await req.json().catch(() => null)
  const chosen: string[] = Array.isArray(body?.repos) ? body.repos.filter((r: unknown): r is string => typeof r === 'string').slice(0, MAX_REPOS) : []
  if (!chosen.length) return NextResponse.json({ error: 'Choose at least one repository.' }, { status: 400 })
  try {
    const { projects, unread } = await studyRepos(me.token, chosen)
    if (!projects.length) return NextResponse.json({ error: 'None of those repositories could be read.' }, { status: 502 })
    return NextResponse.json({ notes: learnFromProjects(projects), studied: projects.length, unread })
  } catch {
    return NextResponse.json({ error: 'GitHub did not accept the saved connection. Connect GitHub again.' }, { status: 502 })
  }
}
