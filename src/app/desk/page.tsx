import type { Metadata } from 'next'
import { getDesk, loadLeads } from '@/lib/desk/server'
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
    // How many times each lead has been called. Asked in batches so a long list stays inside URL limits.
    const tries = new Map<string, number>()
    for (let i = 0; i < rows.length; i += 200) {
      const ids = rows.slice(i, i + 200).map(r => r.id)
      const { data, error: e } = await admin.from('crm_activities').select('contact_id').eq('kind', 'call').in('contact_id', ids).limit(10000)
      if (e) throw new Error(e.message)
      for (const a of (data ?? []) as { contact_id: string }[]) tries.set(a.contact_id, (tries.get(a.contact_id) ?? 0) + 1)
    }
    leads = rows.map(r => ({ ...r, tries: tries.get(r.id) ?? 0 }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <LeadsClient user={user} leads={leads} loadError={error} />
}
