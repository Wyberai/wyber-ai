import type { Metadata } from 'next'
import { getDesk, loadLeads, loadTries } from '@/lib/desk/server'
import { isAppUser } from '@/lib/desk/rules'
import QueueClient from './QueueClient'
import NoAccess from '../NoAccess'
import { loadTasks, withSequenceCalls } from '@/lib/desk/cadence'
import type { LeadRow } from '../LeadsClient'

export const metadata: Metadata = { title: 'Call queue — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskQueuePage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let leads: LeadRow[] = []
  let error: string | null = null
  try {
    const rows = (await loadLeads(admin, user)).filter(l => !isAppUser(l))
    const tries = await loadTries(admin, rows.map(r => r.id))
    leads = withSequenceCalls(rows, await loadTasks(admin, user).catch(() => [])).map(r => ({ ...r, tries: tries.get(r.id) ?? 0 }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <QueueClient user={user} leads={leads} loadError={error} />
}
