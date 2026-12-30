import type { Metadata } from 'next'
import { getDesk, loadLeads } from '@/lib/desk/server'
import { loadDrafts } from '@/lib/desk/agent'
import FollowupsClient from './FollowupsClient'
import type { DraftView } from './DraftCard'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Follow-ups — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskFollowupsPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let drafts: DraftView[] = []
  let error: string | null = null
  try {
    const leads = new Map((await loadLeads(admin, user)).map(l => [l.id, l]))
    drafts = (await loadDrafts(admin, [...leads.keys()])).map(d => {
      const l = leads.get(d.contact_id)!
      return { ...d, lead: { name: l.name, company: l.company, email: l.email, phone: l.phone } }
    })
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <FollowupsClient user={user} drafts={drafts} loadError={error} />
}
