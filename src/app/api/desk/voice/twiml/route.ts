import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { deskMember, type Admin } from '@/lib/desk/server'
import { dialable, marketNow } from '@/lib/desk/dialer'
import { canSee, doNotCall, type DeskLead } from '@/lib/desk/rules'
import { dialXml, fromTwilio, recordedXml, roomXml, sayXml } from '@/lib/desk/twilio'
import { roomFor } from '@/lib/desk/power'

const xml = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/xml' } })

/**
 * Twilio asks what to do with a call. The browser only names a lead; the number comes from our records, and every
 * rule is checked again here, so a tampered page cannot ring someone it should not.
 */
export async function POST(req: NextRequest) {
  const params = Object.fromEntries((await req.formData()).entries()) as Record<string, string>
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin).replace(/\/$/, '')
  if (!fromTwilio(`${base}${req.nextUrl.pathname}${req.nextUrl.search}`, params, req.headers.get('x-twilio-signature'))) return xml(sayXml('Not allowed.'), 403)
  if (req.nextUrl.searchParams.get('say') === 'recorded') return xml(recordedXml)

  const email = (params.From ?? '').replace(/^client:/, '').toLowerCase()
  const admin = createAdminClient() as Admin
  const member = await deskMember(admin, email)
  if (params.room) return member ? xml(roomXml(roomFor(email))) : xml(sayXml('Not allowed.'))
  const lead = (await admin.from('crm_contacts').select('*').eq('id', params.leadId ?? '').maybeSingle()).data as DeskLead | null
  const to = lead && dialable(lead.phone, lead.country)
  if (!member || !lead || !canSee({ email, ...member }, lead) || doNotCall(lead) || !to || to.market !== 'US' || !marketNow('US', new Date()).open) {
    return xml(sayXml('This number cannot be called.'))
  }
  const { error } = await admin.from('desk_calls').insert({ sid: params.CallSid, contact_id: lead.id, by: email, status: 'ringing' })
  if (error) console.error('[desk/voice] call not saved:', error.message)
  return xml(dialXml(to.number, base))
}
