import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadLeads, loadTeam, loadWork } from '@/lib/desk/server'
import { isAppUser, seesAll } from '@/lib/desk/rules'
import type { WorkRow } from '@/lib/desk/work'
import ReportsClient, { type LeadSummary } from './ReportsClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Reports — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskReportsPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  if (!seesAll(user)) redirect('/desk')
  let team: { email: string; name: string }[] = []
  let rows: WorkRow[] = []
  let leads: LeadSummary[] = []
  let error: string | null = null
  try {
    team = await loadTeam(admin)
    rows = await loadWork(admin, 31)
    leads = (await loadLeads(admin, user)).filter(l => !isAppUser(l)).map(l => ({ owner_email: l.owner_email, stage: l.stage, value_usd: l.value_usd, next_action_at: l.next_action_at, enquired_at: l.enquired_at ?? null, answered_at: l.answered_at ?? null }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <ReportsClient user={user} team={team} rows={rows} leads={leads} loadError={error} />
}
