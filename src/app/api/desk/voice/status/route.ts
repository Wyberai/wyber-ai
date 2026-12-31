import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import type { Admin } from '@/lib/desk/server'
import { fromTwilio } from '@/lib/desk/twilio'

/** Twilio's report when a call ends: how long it lasted and where the recording is. */
export async function POST(req: NextRequest) {
  const params = Object.fromEntries((await req.formData()).entries()) as Record<string, string>
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin).replace(/\/$/, '')
  if (!fromTwilio(`${base}${req.nextUrl.pathname}`, params, req.headers.get('x-twilio-signature'))) return new Response('no', { status: 403 })
  const admin = createAdminClient() as Admin
  const { error } = await admin.from('desk_calls').update({
    status: params.DialCallStatus ?? 'completed', duration_s: Number(params.DialCallDuration ?? 0), recording_sid: params.RecordingSid ?? null,
  }).eq('sid', params.CallSid ?? '')
  if (error) console.error('[desk/voice] status not saved:', error.message)
  return new Response('<?xml version="1.0" encoding="UTF-8"?><Response/>', { headers: { 'content-type': 'text/xml' } })
}
