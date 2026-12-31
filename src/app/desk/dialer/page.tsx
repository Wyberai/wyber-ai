import type { Metadata } from 'next'
import { getDesk, loadCallStats, loadLeads } from '@/lib/desk/server'
import { isAppUser } from '@/lib/desk/rules'
import DialerClient, { type DialRow } from './DialerClient'
import NoAccess from '../NoAccess'
import { loadTasks, withSequenceCalls } from '@/lib/desk/cadence'
import { callingReady } from '@/lib/desk/twilio'
import { plivoBrowser, plivoReady } from '@/lib/desk/plivo'

export const metadata: Metadata = { title: 'Dialer — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskDialerPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let leads: DialRow[] = []
  let error: string | null = null
  try {
    const all = (await loadLeads(admin, user)).filter(l => !isAppUser(l))
    // A team lead dials their own leads and unassigned ones, never a lead an SDR is working.
    const mine = all.filter(l => !l.owner_email || l.owner_email.toLowerCase() === user.email)
    const stats = await loadCallStats(admin, mine.map(l => l.id))
    leads = withSequenceCalls(mine, await loadTasks(admin, user).catch(() => [])).map(l => ({ ...l, ...(stats.get(l.id) ?? { tries: 0, today: 0, lastAt: null, lastOutcome: null }) }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <DialerClient india={plivoReady() ? { browser: plivoBrowser() } : null} calling={callingReady()} user={user} leads={leads} loadError={error} />
}
