import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadActivities, loadLead } from '@/lib/desk/server'
import LeadClient from './LeadClient'
import NoAccess from '../../NoAccess'

export const metadata: Metadata = { title: 'Lead — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  const lead = await loadLead(admin, user, (await params).id)
  if (!lead) notFound()
  return <LeadClient user={user} lead={lead} activities={await loadActivities(admin, lead.id)} />
}
