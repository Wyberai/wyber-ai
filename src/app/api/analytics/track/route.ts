import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { parseAgent } from '@/lib/insights/ua'
import { cleanEvents } from '@/lib/insights/events'

// Public beacon endpoint — called from an anonymous visitor's browser via
// the snippet injected into every published app, not from an authenticated
// WyberAi session. No auth check by design; RLS on page_views additionally
// restricts inserts to sane shape and reads to the project owner only.
//
// Two kinds of beacon: a page load (one row in page_views) and a batch of things done on the page (rows in analytics_events).
// Crawlers and monitors are not recorded. Every value is cut to a short length and the event names are limited to a known set, so a
// forged beacon can add noise to its own project's numbers but nothing more. Nothing here ever raises an error to the visitor.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    if (!body?.projectId || !body?.sessionId) {
      return NextResponse.json({ error: 'Missing projectId or sessionId' }, { status: 400, headers: CORS_HEADERS })
    }
    const ua = req.headers.get('user-agent')
    const agent = parseAgent(ua)
    // Not recorded, and not told why: a crawler gets the same quiet answer as everyone.
    if (agent.bot) return new NextResponse(null, { status: 204, headers: CORS_HEADERS })

    const projectId = String(body.projectId).slice(0, 100)
    const sessionId = String(body.sessionId).slice(0, 100)
    const country = (req.headers.get('x-vercel-ip-country') ?? '').toUpperCase().match(/^[A-Z]{2}$/)?.[0] ?? null
    const admin = await createAdminClient()

    if (Array.isArray(body.events)) {
      const events = cleanEvents(body.events)
      if (events.length) {
        // The table arrives with a migration. Until it has been run this fails quietly and the page-load counts carry on.
        await admin.from('analytics_events').insert(events.map(e => ({ project_id: projectId, session_id: sessionId, kind: e.kind, name: e.name, path: e.path, value: e.value, country, device: agent.device })))
      }
      return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
    }

    const row = {
      project_id: projectId,
      path: String(body.path || '/').slice(0, 500),
      referrer: body.referrer ? String(body.referrer).slice(0, 500) : null,
      session_id: sessionId,
      user_agent: ua?.slice(0, 300) || null,
    }
    // Country and device are new columns. If the migration has not been run yet, record the page load without them.
    const first = await admin.from('page_views').insert({ ...row, country, device: agent.device })
    if (first.error) await admin.from('page_views').insert(row)

    // Always 204 regardless of insert outcome — a tracking beacon must never
    // surface an error to the visitor's browser or retry-storm the endpoint.
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
  } catch {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
  }
}
