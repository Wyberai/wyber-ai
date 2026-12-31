import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { deskMember, isId, type Admin } from '@/lib/desk/server'
import { dialable } from '@/lib/desk/dialer'
import { canSee, type DeskLead } from '@/lib/desk/rules'
import { appBase, bridgeXml, emptyXml, fromPlivo, indiaBlock, speakXml } from '@/lib/desk/plivo'

const reply = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/xml' } })

interface CallRow { id: string; contact_id: string | null; by: string; status: string; created_at: string; duration_s: number | null }

/**
 * Plivo's requests during a call. The lead and SDR come from the record we made when the SDR pressed Call, never from
 * what is sent here, and the rules are checked again before anyone is rung.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ event: string; call: string }> }) {
  const { event, call } = await params
  const form = Object.fromEntries((await req.formData()).entries()) as Record<string, string>
  if (event === 'notice') return reply(speakXml('This call may be recorded for quality.'))
  const base = appBase(req.nextUrl.origin)
  if (!fromPlivo(`${base}${req.nextUrl.pathname}`, form, req.headers)) return reply(speakXml('Not allowed.'), 403)

  const admin = createAdminClient() as Admin
  const id = event === 'browser' ? form['X-PH-Call'] ?? '' : call
  if (!isId(id)) return reply(speakXml('This call cannot be made.'))
  const row = (await admin.from('desk_calls').select('*').eq('id', id).maybeSingle()).data as CallRow | null
  if (!row) return reply(speakXml('This call cannot be made.'))
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await admin.from('desk_calls').update(patch).eq('id', id)
    if (error) console.error(`[desk/plivo] ${event} not saved:`, error.message)
  }

  if (event === 'answer' || event === 'browser') {
    // One record, one call, and only just after it was asked for.
    const fresh = row.status === 'waiting' && Date.now() - Date.parse(row.created_at) < 3 * 60_000
    const member = await deskMember(admin, row.by)
    const lead = (await admin.from('crm_contacts').select('*').eq('id', row.contact_id ?? '').maybeSingle()).data as DeskLead | null
    if (!fresh || !member || !lead || !canSee({ email: row.by, ...member }, lead) || indiaBlock(lead)) return reply(speakXml('This number cannot be called.'))
    await save({ sid: form.CallUUID || `plivo-${id}`, status: 'ringing' })
    return reply(bridgeXml(dialable(lead.phone, lead.country)!.number, base, id))
  }
  if (event === 'done') await save({ status: form.DialStatus || 'completed', leg2: form.DialBLegUUID || null })
  else if (event === 'record') {
    if (form.RecordUrl) await save({ recording_url: form.RecordUrl, recording_sid: form.RecordingID || id })
  } else if (event === 'hangup') {
    const talked = row.status === 'completed' || row.status === 'ringing'
    await save({ duration_s: talked ? Number(form.Duration ?? 0) || 0 : 0, ...(row.status === 'waiting' ? { status: 'not picked up' } : {}) })
  } else return reply(emptyXml, 404)
  return reply(emptyXml)
}
