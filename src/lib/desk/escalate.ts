// An enquiry nobody has answered: the team lead hears after 30 minutes, and after two hours it goes to another SDR
// who is working. Run by the scheduled job; each step happens once per enquiry.

import { sendDeskEnquiryAlert } from '@/lib/email'
import { doNotCall, type DeskLead } from './rules'
import { minutesBetween, pickOwner } from './speed'
import { available, loadMembers, onDuty, tellLeads } from './team'
import type { Admin } from './server'

export const ESCALATE_AFTER_MIN = 30
export const REASSIGN_AFTER_MIN = 120

/** Claim a step so it cannot happen twice. False when it already has. */
async function once(admin: Admin, contactId: string, dedupe: string, why: string): Promise<boolean> {
  const { error } = await admin.from('desk_drafts').insert({ contact_id: contactId, kind: 'alert', status: 'sent', dedupe, why })
  return !error
}

export async function escalate(admin: Admin, now: Date = new Date(), max = 20): Promise<{ told: number; moved: number }> {
  const out = { told: 0, moved: 0 }
  // Older than a week is a backlog for the team lead's screen, not something to email about.
  const { data } = await admin.from('crm_contacts').select('*').gte('enquired_at', new Date(now.getTime() - 7 * 86_400_000).toISOString()).is('answered_at', null).limit(500)
  const team = (await loadMembers(admin)).filter(m => m.active !== false)
  for (const lead of (data ?? []) as DeskLead[]) {
    if (out.told + out.moved >= max) break
    if (!lead.enquired_at || lead.answered_at || doNotCall(lead) || lead.stage === 'meeting_booked') continue
    const mins = minutesBetween(lead.enquired_at, now)
    if (mins >= ESCALATE_AFTER_MIN && await once(admin, lead.id, `escalate:${lead.id}:${lead.enquired_at}`, 'Unanswered enquiry')) {
      await tellLeads(admin, lead, `Unanswered for ${mins} minutes: ${lead.name}`, `Nobody has answered yet. It is with ${lead.owner_email ?? 'no one'}.`)
      out.told++
    }
    if (mins < REASSIGN_AFTER_MIN) continue
    const others = team.filter(m => m.email !== lead.owner_email && m.role !== 'lead' && onDuty(m, now))
    const next = pickOwner(available(others, now), [])
    if (!next || !await once(admin, lead.id, `reassign:${lead.id}:${lead.enquired_at}`, 'Unanswered enquiry moved')) continue
    await admin.from('crm_contacts').update({ owner_email: next, updated_at: now.toISOString() }).eq('id', lead.id)
    await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'system', summary: `Moved to ${next}: unanswered for ${mins} minutes`, by: null })
    await sendDeskEnquiryAlert(next, { id: lead.id, name: lead.name, company: lead.company, phone: lead.phone, email: lead.email, why: `Waiting ${mins} minutes. It is yours now.`, blocked: false, whatsapp: null })
      .catch(e => console.error('[desk/escalate] alert failed:', e instanceof Error ? e.message : e))
    out.moved++
  }
  return out
}
