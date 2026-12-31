import type { Metadata } from 'next'
import { getDesk, loadLeads } from '@/lib/desk/server'
import { isAppUser, type DeskLead } from '@/lib/desk/rules'
import PipelineClient from './PipelineClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Pipeline — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskPipelinePage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let leads: DeskLead[] = []
  let error: string | null = null
  try { leads = (await loadLeads(admin, user)).filter(l => !isAppUser(l)) } catch (e) { error = e instanceof Error ? e.message : 'unknown error' }
  return <PipelineClient user={user} leads={leads} loadError={error} />
}
