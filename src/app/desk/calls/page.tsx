import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadLeads, loadTeam } from '@/lib/desk/server'
import { callingReady } from '@/lib/desk/twilio'
import { plivoReady } from '@/lib/desk/plivo'
import type { CallRow, Cost, Deal } from '@/lib/desk/spend'
import CallsClient from './CallsClient'
import { average } from '@/lib/desk/training'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Calls and spend — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskCallsPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  if (user.role === 'sdr') redirect('/desk')
  let calls: CallRow[] = []
  let costs: Cost[] = []
  let deals: Deal[] = []
  let team: { email: string; name: string }[] = []
  let scored: Record<string, number> = {}
  let error: string | null = null
  try {
    const leads = await loadLeads(admin, user)
    const names = new Map(leads.map(l => [l.id, l.name]))
    deals = leads.map(l => ({ owner_email: l.owner_email, stage: l.stage, value_usd: l.value_usd, closed_at: (l as { closed_at?: string | null }).closed_at ?? null }))
    team = await loadTeam(admin)
    const since = new Date(Date.now() - 190 * 86_400_000).toISOString()
    const c = await admin.from('desk_calls').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(2000)
    if (c.error) throw new Error(c.error.message)
    calls = ((c.data ?? []) as CallRow[]).map(x => ({ ...x, name: x.contact_id ? names.get(x.contact_id) : undefined }))
    if (user.role === 'admin') {
      const k = await admin.from('desk_costs').select('*').order('created_at', { ascending: true })
      if (k.error) throw new Error(k.error.message)
      costs = (k.data ?? []) as Cost[]
    } else {
      deals = []
      calls = calls.map(x => ({ ...x, cost_usd: null }))
    }
    const s = ((await admin.from('desk_scores').select('call_id, scores')).data ?? []) as { call_id: string; scores: Record<string, number> }[]
    scored = Object.fromEntries(s.map(x => [x.call_id, average(x.scores)]))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <CallsClient scored={scored} user={user} calls={calls} costs={costs} deals={deals} team={team} calling={callingReady() || plivoReady()} loadError={error} />
}
