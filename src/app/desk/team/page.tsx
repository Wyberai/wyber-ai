import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadLeads } from '@/lib/desk/server'
import { isAppUser, seesAll } from '@/lib/desk/rules'
import TeamClient, { type AssignRow, type Member } from './TeamClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Team — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskTeamPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  if (!seesAll(user)) redirect('/desk')

  let team: Member[] = []
  let leads: AssignRow[] = []
  let error: string | null = null
  try {
    const t = await admin.from('sales_team').select('*').order('name', { ascending: true })
    if (t.error) throw new Error(t.error.message)
    team = (t.data ?? []) as Member[]
    leads = (await loadLeads(admin, user)).filter(l => !isAppUser(l)).map(l => ({ id: l.id, name: l.name, company: l.company, country: l.country, source: l.source, stage: l.stage, owner_email: l.owner_email }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <TeamClient user={user} team={team} leads={leads} loadError={error} />
}
