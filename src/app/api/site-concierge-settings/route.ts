// The owner's switch for the site assistant (see lib/agent-ready/concierge/settings.ts). Owner only.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { conciergeAvailable, normalizeSettings, readSettings, readUsage, writeSettings } from '@/lib/agent-ready/concierge/settings'
import { ownerIsPaid } from '@/lib/agent-ready/concierge/plan'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function owned(req: NextRequest, projectId: string) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return { ok: false as const, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!UUID.test(projectId)) return { ok: false as const, error: NextResponse.json({ error: 'Missing project.' }, { status: 400 }) }
  const db = await createServiceClient()
  const { data: project } = await db.from('projects').select('id, user_id').eq('id', projectId).maybeSingle()
  // Not found and not yours look the same.
  if (!project || project.user_id !== user.id) return { ok: false as const, error: NextResponse.json({ error: 'Not found.' }, { status: 404 }) }
  return { ok: true as const, db, paid: await ownerIsPaid(db, user.id) }
}

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const o = await owned(req, projectId)
  if (!o.ok) return o.error
  return NextResponse.json({ available: conciergeAvailable(), paid: o.paid, settings: await readSettings(o.db as never, projectId), usage: await readUsage(o.db as never, projectId) })
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { projectId?: unknown; enabled?: unknown; dailyTurns?: unknown; greeting?: unknown }
  const projectId = String(body.projectId ?? '')
  const o = await owned(req, projectId)
  if (!o.ok) return o.error
  // Turning it on needs the platform to have it on: the assistant uses an AI model on every message.
  if (body.enabled === true && !o.paid) return NextResponse.json({ error: 'The site assistant is part of the paid plans.' }, { status: 402 })
  if (body.enabled === true && !conciergeAvailable()) return NextResponse.json({ error: 'The site assistant is not available yet.' }, { status: 409 })
  const current = await readSettings(o.db as never, projectId)
  const next = normalizeSettings({ ...current, ...(body.enabled !== undefined ? { enabled: body.enabled === true } : {}), ...(body.dailyTurns !== undefined ? { dailyTurns: body.dailyTurns } : {}), ...(body.greeting !== undefined ? { greeting: body.greeting } : {}) })
  if (!(await writeSettings(o.db as never, projectId, next))) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
  return NextResponse.json({ available: conciergeAvailable(), paid: o.paid, settings: next, usage: await readUsage(o.db as never, projectId) })
}
