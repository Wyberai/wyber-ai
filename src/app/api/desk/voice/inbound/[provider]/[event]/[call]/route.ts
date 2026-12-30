import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { isId, type Admin } from '@/lib/desk/server'
import { flagEnquiry } from '@/lib/desk/inbound'
import { normalizePhone } from '@/lib/crm/contact'
import type { DeskLead } from '@/lib/desk/rules'
import * as twilio from '@/lib/desk/twilio'
import * as plivo from '@/lib/desk/plivo'

const reply = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/xml' } })

/**
 * Someone ringing our number. The number's voice address is /api/desk/voice/inbound/<twilio|plivo>/call/new.
 * Their SDR's phone rings first; with no answer they can leave a message. Either way the lead is flagged as waiting.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string; event: string; call: string }> }) {
  const { provider, event, call } = await params
  const form = Object.fromEntries((await req.formData()).entries()) as Record<string, string>
  const base = plivo.appBase(req.nextUrl.origin)
  const url = `${base}${req.nextUrl.pathname}`
  const india = provider === 'plivo'
  const voice = india ? plivo : twilio
  const signed = india ? plivo.fromPlivo(url, form, req.headers) : twilio.fromTwilio(url, form, req.headers.get('x-twilio-signature'))
  if (!signed) return reply(plivo.emptyXml, 403)
  const admin = createAdminClient() as Admin

  if (event === 'call') {
    const from = normalizePhone(form.From)
    const lead = from ? ((await admin.from('crm_contacts').select('*').eq('phone_norm', from).limit(1)).data?.[0] ?? null) as DeskLead | null : null
    let owner = lead?.owner_email ?? null
    if (lead) {
      // They are asking for us now: alert the SDR and start the clock, the same as any enquiry.
      await flagEnquiry(admin, lead, `Rang us back from ${form.From}`, { sendInfo: false }).catch(e => console.error('[desk/inbound] not flagged:', e instanceof Error ? e.message : e))
      owner = ((await admin.from('crm_contacts').select('owner_email').eq('id', lead.id).maybeSingle()).data as { owner_email: string | null } | null)?.owner_email ?? owner
    }
    const member = owner ? (await admin.from('sales_team').select('phone, away, active').eq('email', owner).maybeSingle()).data as { phone: string | null; away?: boolean; active?: boolean } | null : null
    const phone = member && member.active !== false && !member.away ? member.phone : null
    const { data, error } = await admin.from('desk_calls').insert({
      sid: form.CallSid || form.CallUUID, provider: india ? 'plivo' : 'twilio', direction: 'in', contact_id: lead?.id ?? null, by: owner ?? 'call back', status: 'ringing',
    }).select('id').single()
    if (error) { console.error('[desk/inbound] call not saved:', error.message); return reply(voice.messageXml(base, 'unsaved')) }
    return reply(voice.callbackXml(phone, base, data.id))
  }

  if (!isId(call)) return reply(voice.byeXml)
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await admin.from('desk_calls').update(patch).eq('id', call)
    if (error) console.error(`[desk/inbound] ${event} not saved:`, error.message)
  }
  if (event === 'after') {
    const answered = form.DialStatus === 'completed' || form.DialCallStatus === 'completed'
    await save({ status: answered ? 'completed' : 'missed', ...(form.DialCallDuration ? { duration_s: Number(form.DialCallDuration) } : {}) })
    return reply(answered ? voice.byeXml : voice.messageXml(base, call))
  }
  if (event === 'record') {
    const link = india ? form.RecordUrl : form.RecordingUrl
    if (link) await save(india ? { recording_url: link, recording_sid: form.RecordingID || call } : { recording_sid: form.RecordingSid })
  }
  return reply(voice.byeXml)
}
