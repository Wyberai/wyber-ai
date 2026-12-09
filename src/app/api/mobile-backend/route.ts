import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { decrypt } from '@/lib/secrets-crypto'
import { mobileBackendEnabled } from '@/lib/mobile-backend/flag'
import { handleMobileBackend } from '@/lib/mobile-backend/handler'
import { supabaseStore } from '@/lib/mobile-backend/store'

// The backend of generated phone apps: sign-in, cloud-saved records, push tokens and the integration gateway. Called by the phone app (and by its
// hosted web version), so it answers any origin; it is protected by signed tokens, not cookies. Off unless MOBILE_BACKEND=on.
export const maxDuration = 60

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' }

export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }) }

export async function POST(req: NextRequest) {
  if (!mobileBackendEnabled()) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404, headers: CORS })
  const body = await req.json().catch(() => null)
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const admin = await createAdminClient()
  const secret = process.env.MOBILE_BACKEND_SECRET || process.env.SECRETS_ENCRYPTION_KEY || ''
  const r = await handleMobileBackend(body, bearer, {
    store: supabaseStore(admin, decrypt), secret, ip,
    allow: (key, max, windowMs) => rateLimit(key, max, windowMs).allowed,
  })
  return NextResponse.json(r.body, { status: r.status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
}
