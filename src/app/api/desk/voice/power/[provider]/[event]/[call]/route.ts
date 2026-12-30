import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { isId, type Admin } from '@/lib/desk/server'
import { doNotCall, type DeskLead } from '@/lib/desk/rules'
import { OVER, roomFor } from '@/lib/desk/power'
import * as twilio from '@/lib/desk/twilio'
import * as plivo from '@/lib/desk/plivo'

const reply = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/xml' } })

interface Row { id: string; contact_id: string | null; by: string; status: string }

/** What the phone provider asks and reports during a power dialer call. Every request must carry their signature. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string; event: string; call: string }> }) {
  const { provider, event, call } = await params
  const form = Object.fromEntries((await req.formData()).entries()) as Record<string, string>
  const base = plivo.appBase(req.nextUrl.origin)
  const url = `${base}${req.nextUrl.pathname}`
  const india = provider === 'plivo'
  const signed = india ? plivo.fromPlivo(url, form, req.headers) : twilio.fromTwilio(url, form, req.headers.get('x-twilio-signature'))
  if (!signed) return reply(plivo.emptyXml, 403)

  // The SDR's own phone answering: put it in their room.
  if (india && event === 'agent') return reply(/^desk-[0-9a-f]{20}$/.test(call) ? plivo.roomXml(call) : plivo.emptyXml)
  if (!isId(call)) return reply(plivo.emptyXml, 404)

  const admin = createAdminClient() as Admin
  const row = (await admin.from('desk_calls').select('*').eq('id', call).maybeSingle()).data as Row | null
  if (!row) return reply(plivo.emptyXml, 404)
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await admin.from('desk_calls').update(patch).eq('id', call)
    if (error) console.error(`[desk/power] ${event} not saved:`, error.message)
  }

  if (event === 'answer') {
    const lead = (await admin.from('crm_contacts').select('*').eq('id', row.contact_id ?? '').maybeSingle()).data as DeskLead | null
    if (!lead || doNotCall(lead) || !lead.enquired_at || OVER.includes(row.status)) return reply(india ? plivo.byeXml : twilio.byeXml)
    // The SDR may have left while it rang. Nobody is ever put into an empty room.
    if (!await (india ? plivo.roomLive(roomFor(row.by)) : twilio.roomLive(roomFor(row.by))).catch(() => false)) {
      return reply(india ? plivo.speakXml('Sorry, we will call you back.') : twilio.sayXml('Sorry, we will call you back.'))
    }
    await save({ status: 'in-progress', ...(india ? { sid: form.CallUUID || `plivo-${call}` } : {}) })
    return reply(india ? plivo.joinXml(roomFor(row.by), base, call) : twilio.joinXml(roomFor(row.by), base, call))
  }
  if (event === 'status') {
    const status = form.CallStatus
    if (status === 'ringing' && row.status === 'waiting') await save({ status: 'ringing' })
    else if (OVER.includes(status)) await save({ status, duration_s: Number(form.CallDuration ?? 0) || 0 })
  } else if (event === 'hangup') {
    // Answered means we saw the answer; otherwise it was never picked up.
    const answered = row.status === 'in-progress'
    await save({ status: answered ? 'completed' : /busy/i.test(`${form.CallStatus} ${form.HangupCause}`) ? 'busy' : 'no-answer', duration_s: answered ? Number(form.Duration ?? 0) || 0 : 0 })
  } else if (event === 'record') {
    const link = india ? form.RecordUrl : form.RecordingUrl
    if (link) await save(india ? { recording_url: link, recording_sid: form.RecordingID || call } : { recording_sid: form.RecordingSid })
  }
  return reply(plivo.emptyXml)
}
