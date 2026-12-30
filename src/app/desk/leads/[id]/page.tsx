import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadActivities, loadLead } from '@/lib/desk/server'
import { loadPlays } from '@/lib/desk/outbound'
import { loadDrafts } from '@/lib/desk/agent'
import { PLAYS } from '@/lib/desk/plays'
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
  return <LeadClient drafts={drafts} user={user} lead={lead} activities={await loadActivities(admin, lead.id)} plays={plays.map(x => ({ key: x.key, label: x.label, whatsapp: x.whatsapp, off: x.mode === 'off' }))} />
}
