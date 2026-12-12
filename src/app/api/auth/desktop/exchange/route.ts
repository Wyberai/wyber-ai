import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { readCode } from '@/lib/desktop-auth'
import { hit } from '@/lib/agency/limits'

// POST { code, verifier } from the desktop app. The code came from /api/auth/desktop/issue; the verifier never left the app.
// On success this response carries the session cookies for the app's own window: a new session, not the browser's.
export async function POST(req: NextRequest) {
  const noStore = { 'Cache-Control': 'no-store' }
  const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: noStore })

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await hit(`desktop-auth:${ip}`, 20, 10 * 60_000))) return fail(429, 'Too many tries. Wait a few minutes and try again.')

  const { code, verifier } = await req.json().catch(() => ({} as { code?: unknown; verifier?: unknown }))
  const read = readCode(code, verifier)
  if (!read) return fail(400, 'That sign-in expired or was not started from this app. Try again.')

  // A session for this user, made server-side: no email is sent, and the browser's tokens are never involved.
  const admin = createAdminClient()
  const { data: found, error: findErr } = await admin.auth.admin.getUserById(read.userId)
  const email = found?.user?.email
  if (findErr || !email) return fail(400, 'That account could not be found.')
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const tokenHash = link?.properties?.hashed_token
  if (linkErr || !tokenHash) return fail(500, 'Could not sign you in. Try again.')

  const supabase = await createClient()
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
  if (error || !data.session) return fail(500, 'Could not sign you in. Try again.')
  return NextResponse.json({ ok: true }, { headers: noStore })
}
