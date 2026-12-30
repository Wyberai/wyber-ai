import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadActivities, loadLead } from '@/lib/desk/server'
import { loadPlays } from '@/lib/desk/outbound'
import { loadDrafts } from '@/lib/desk/agent'
import { PLAYS } from '@/lib/desk/plays'
import { loadSequences } from '@/lib/desk/cadence'
import { callingReady } from '@/lib/desk/twilio'
import { plivoBrowser, plivoReady } from '@/lib/desk/plivo'
import LeadClient from './LeadClient'
import NoAccess from '../../NoAccess'

export const metadata: Metadata = { title: 'Lead — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  const lead = await loadLead(admin, user, (await params).id)
  if (!lead) notFound()
  // Before the outbound migration is run the built-in messages still show.
  const plays = await loadPlays(admin).catch(() => PLAYS.map(x => ({ ...x, mode: 'ask' as const })))
  const drafts = (await loadDrafts(admin, [lead.id]).catch(() => [])).map(d => ({ ...d, lead: { name: lead.name, company: lead.company, email: lead.email, phone: lead.phone } }))
  const sequences = await loadSequences(admin).catch(() => [])
  const going = (await admin.from('desk_enrollments').select('sequence_id, step, note').eq('contact_id', lead.id).eq('status', 'active').limit(1)).data?.[0] as { sequence_id: string; step: number; note: string | null } | undefined
  const seq = going && sequences.find(s => s.id === going.sequence_id)
  return <LeadClient india={plivoReady() ? { browser: plivoBrowser() } : null} calling={callingReady()} sequences={sequences.filter(s => s.active).map(s => ({ id: s.id, name: s.name }))} running={going && seq ? { name: seq.name, step: going.step, steps: seq.steps.length, note: going.note } : null} drafts={drafts} user={user} lead={lead} activities={await loadActivities(admin, lead.id)} plays={plays.map(x => ({ key: x.key, label: x.label, whatsapp: x.whatsapp, off: x.mode === 'off' }))} />
}
