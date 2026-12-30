// What happens the moment someone shows interest: they are in the CRM, someone owns them, that person is told, the
// information email goes (where asked for), and the clock runs until a person answers.

import { syncIncoming } from '@/lib/crm/db'
import { normalizeEmail, normalizePhone } from '@/lib/crm/contact'
import type { Incoming } from '@/lib/crm/upsert'
import { sendDeskEnquiryAlert } from '@/lib/email'
import { followUp, stopEmails } from './outbound'
import { available, holder, loadMembers } from './team'
import { fill, PLAY, varsFor } from './plays'
import { doNotCall, type DeskLead, type DeskUser } from './rules'
import { isWaiting, pickOwner, whatsappLink } from './speed'
import type { Admin } from './server'

type Lead = DeskLead & { enquired_at?: string | null; answered_at?: string | null }
export const INFO_PLAY = 'info_request'

/**
 * Start the clock on a lead already in the CRM. `sendInfo` also emails them the information, unless a team lead has
 * set that message to "ask" or "off". Someone already waiting is not alerted about twice.
 */
export async function flagEnquiry(admin: Admin, lead: Lead, why: string, opts: { sendInfo?: boolean; now?: Date } = {}): Promise<{ infoSent: boolean }> {
  const now = opts.now ?? new Date()
  const all = await loadMembers(admin)
  const team = all.filter(m => m.active !== false)

  // Never to someone who has been switched off.
  let owner = holder(lead.owner_email, all)
  if (!owner && team.length) {
    const recent = await admin.from('crm_contacts').select('owner_email').gte('enquired_at', new Date(now.getTime() - 7 * 86_400_000).toISOString())
    owner = pickOwner(available(team, now), ((recent.data ?? []) as { owner_email: string | null }[]).map(r => r.owner_email))
  }
  const sdr = team.find(t => t.email === owner)
  const fresh = !isWaiting(lead)
  const blocked = doNotCall(lead)
  // Someone parked or lost who comes back is live again. A customer stays a customer.
  const back = fresh && !blocked && (lead.stage === 'lost' || lead.stage === 'nurture')

  if (fresh || owner !== lead.owner_email) {
    const patch = { owner_email: owner, ...(fresh ? { enquired_at: now.toISOString(), answered_at: null, enquiry: why.slice(0, 300) } : {}), ...(back ? { stage: 'replied', closed_at: null, lost_reason: null } : {}), updated_at: now.toISOString() }
    const { error } = await admin.from('crm_contacts').update(patch).eq('id', lead.id)
    if (error) throw new Error(error.message)
  }

  if (fresh) {
    // Whatever was being sent to them was written for someone who had not got in touch.
    await stopEmails(admin, lead.id).catch(() => {})
    if (lead.stage === 'won') why = `Existing customer. ${why}`
    await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'system', summary: `Enquiry: ${why}`.slice(0, 900), by: null })
    const hello = fill(PLAY.get(INFO_PLAY)!.whatsapp, varsFor(lead, sdr?.name ?? 'the team'))
    await sendDeskEnquiryAlert(owner, {
      id: lead.id, name: lead.name, company: lead.company, phone: lead.phone, email: lead.email, why, blocked,
      whatsapp: blocked ? null : whatsappLink(lead.phone, hello),
    }).catch(e => console.error('[desk/inbound] alert failed:', e instanceof Error ? e.message : e))
  }

  if (opts.sendInfo) {
    const user: DeskUser = { email: owner ?? 'auto', name: sdr?.name ?? 'The WyberAi team', role: 'sdr' }
    const r = await followUp(admin, { ...lead, owner_email: owner }, INFO_PLAY, user)
    // An SDR must be able to see that the person who asked got nothing.
    if (r && !r.sent && r.note !== 'Ready to send') {
      await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'system', summary: `Information email not sent: ${r.note}`.slice(0, 900), by: null })
    }
    return { infoSent: !!r?.sent }
  }
  return { infoSent: false }
}

/**
 * An enquiry from outside (a booking, a form): put them in the CRM, then start the clock. Returns the lead, or null
 * when it could not be done. Never throws.
 */
export async function recordEnquiry(admin: Admin, incoming: Incoming, why: string, opts: { sendInfo?: boolean } = {}): Promise<string | null> {
  try {
    const res = await syncIncoming(admin, [incoming])
    if (res.errors.length) console.error('[desk/inbound] crm sync:', res.errors.join('; '))
    // The same person may already be there from another source, so look the way the sync matches.
    const keys: [string, string | null][] = [['source_ref', incoming.source_ref ?? null], ['email', normalizeEmail(incoming.email)], ['phone_norm', normalizePhone(incoming.phone)]]
    for (const [col, value] of keys) {
      if (!value) continue
      const { data } = await admin.from('crm_contacts').select('*').eq(col, value).limit(1)
      if (data?.[0]) {
        await flagEnquiry(admin, data[0] as Lead, why, opts)
        return (data[0] as Lead).id
      }
    }
  } catch (e) {
    console.error('[desk/inbound] enquiry not recorded:', e instanceof Error ? e.message : e)
  }
  return null
}

/** A person has answered: the clock stops. The automatic email does not count. */
export async function markAnswered(admin: Admin, lead: Lead, now: Date = new Date()): Promise<void> {
  if (!isWaiting(lead)) return
  const { error } = await admin.from('crm_contacts').update({ answered_at: now.toISOString() }).eq('id', lead.id)
  if (error) console.error('[desk/inbound] could not stop the clock:', error.message)
}
