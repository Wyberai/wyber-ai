// Start the first-contact emails for many new leads at once. A team lead presses it; a batch at a time.

import { mayNotEmail, normalizeEmail } from '@/lib/crm/contact'
import { doNotCall, isAppUser, type DeskLead, type DeskUser } from './rules'
import { readiness, startPlay } from './outbound'
import { loadMembers } from './team'
import type { Admin } from './server'

export const BULK_PLAY = 'stage_new'
export const BATCH = 40

/** New leads with a usable address who have never had the first-contact emails, best first. */
export async function bulkEligible(admin: Admin): Promise<DeskLead[]> {
  const had = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('desk_sends').select('contact_id').eq('play', BULK_PLAY).range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const s of (data ?? []) as { contact_id: string }[]) had.add(s.contact_id)
    if (!data || data.length < 1000) break
  }
  const out: DeskLead[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('crm_contacts').select('*').eq('stage', 'new').not('email', 'is', null).order('score', { ascending: false }).range(from, from + 999)
    if (error) throw new Error(error.message)
    // Someone who got in touch is a person's job, not a cold sequence.
    out.push(...((data ?? []) as DeskLead[]).filter(l => !had.has(l.id) && !l.enquired_at && !isAppUser(l) && !doNotCall(l) && !!normalizeEmail(l.email)
      && !mayNotEmail(l.email) && l.email_status !== 'invalid' && l.email_status !== 'unsubscribed'))
    if (!data || data.length < 1000) return out
  }
}

export async function bulkStart(admin: Admin, user: DeskUser): Promise<{ queued: number; failed: number; left: number; problem: string | null }> {
  const ready = await readiness()
  const eligible = await bulkEligible(admin)
  if (ready.problem) return { queued: 0, failed: 0, left: eligible.length, problem: ready.problem }
  const team = await loadMembers(admin)
  let queued = 0, failed = 0, problem: string | null = null
  const began = Date.now()
  for (const lead of eligible.slice(0, BATCH)) {
    // Stop with time to spare, so the page gets an answer and the rest wait for the next press.
    if (Date.now() - began > 240_000) break
    const owner = team.find(m => m.email === lead.owner_email)
    try {
      // Signed by the person who holds the lead.
      const r = await startPlay(admin, lead, BULK_PLAY, { email: user.email, name: owner?.name ?? 'The WyberAi team', role: 'sdr' })
      if (r.ok) queued++
      else { failed++; problem = r.error }
    } catch (e) {
      failed++; problem = e instanceof Error ? e.message : 'failed'
    }
  }
  return { queued, failed, left: eligible.length - queued - failed, problem }
}
