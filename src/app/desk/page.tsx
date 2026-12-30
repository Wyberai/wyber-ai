import type { Metadata } from 'next'
import { getDesk, loadLeads, loadTries } from '@/lib/desk/server'
import LeadsClient, { type LeadRow } from './LeadsClient'
import NoAccess from './NoAccess'

export const metadata: Metadata = { title: 'Sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />

  let leads: LeadRow[] = []
  let error: string | null = null
  try {
    const rows = await loadLeads(admin, user)
    const tries = await loadTries(admin, rows.map(r => r.id))
    leads = rows.map(r => ({ ...r, tries: tries.get(r.id) ?? 0 }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <LeadsClient user={user} leads={leads} loadError={error} />
}
