export const runtime = 'nodejs'

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { mayActOnProject } from '@/lib/project-access'
import { summarize, type EventRow, type ViewRow } from '@/lib/insights/summary'

// The numbers for the Insights panel: visits, where they came from, on what, what people did and how fast the page was, with the
// period before it for comparison. For people who may open the project. Reads what the tracker saved; the new columns and the events
// table arrive with a migration, so each is asked for and, if it is not there yet, left out rather than failing.

const DAY = 24 * 60 * 60 * 1000
const LIMIT = 20000

export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const url = new URL(req.url)
  const projectId = url.searchParams.get('projectId') ?? ''
  const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 7
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  const now = Date.now()
  const since = new Date(now - days * DAY).toISOString()
  const before = new Date(now - 2 * days * DAY).toISOString()

  const readViews = async (withNew: boolean) => admin.from('page_views')
    .select(withNew ? 'session_id, path, referrer, user_agent, country, device, created_at' : 'session_id, path, referrer, user_agent, created_at')
    .eq('project_id', projectId).gte('created_at', before).order('created_at', { ascending: false }).limit(LIMIT)
  let viewsRes = await readViews(true)
  if (viewsRes.error) viewsRes = await readViews(false)
  if (viewsRes.error) return NextResponse.json({ error: 'Could not read the visits.' }, { status: 500 })
  const all = (viewsRes.data ?? []) as unknown as ViewRow[]
  const views = all.filter(v => v.created_at >= since)
  const previous = all.filter(v => v.created_at < since)

  const eventsRes = await admin.from('analytics_events').select('session_id, kind, name, value, country, device, created_at')
    .eq('project_id', projectId).gte('created_at', since).order('created_at', { ascending: false }).limit(LIMIT)
  const eventsAvailable = !eventsRes.error
  const events = (eventsRes.data ?? []) as unknown as EventRow[]

  return NextResponse.json({
    days, eventsAvailable,
    firstEventAt: events.length ? events[events.length - 1].created_at : null,
    truncated: all.length >= LIMIT || events.length >= LIMIT,
    summary: summarize(views, events, previous),
  })
}
