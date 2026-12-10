// Public: a published app reports a filled form. See lib/app-connect/handler.ts for everything it can and cannot do.
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { handleFormEntry } from '@/lib/app-connect/handler'
import { formsStore, runJob, tellOwner } from '@/lib/app-connect/server'
import { announceEnquiry } from '@/lib/notifications/events'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
const MAX_BODY = 12_000

export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }) }

export async function POST(req: NextRequest) {
  const text = await req.text().catch(() => '')
  if (text.length > MAX_BODY) return NextResponse.json({ ok: false, error: 'Too large.' }, { status: 413, headers: CORS })
  let body: unknown = null
  try { body = JSON.parse(text) } catch { /* the handler refuses it */ }
  try {
    const db = await createAdminClient()
    const reply = await handleFormEntry(body, {
      store: formsStore(db),
      ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown',
      allow: async (key, max, windowMs) => (await rateLimitDb(key, max, windowMs)).allowed,
      run: runJob,
      received: (ownerId, projectId, name) => announceEnquiry(db, ownerId, projectId, name),
      broken: async (ownerId, projectId, id, why) => { await tellOwner(db, ownerId, projectId, id, why) },
    })
    return NextResponse.json(reply.body, { status: reply.status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[app-forms]', e)
    return NextResponse.json({ ok: false, error: 'Could not send that.' }, { status: 500, headers: CORS })
  }
}
