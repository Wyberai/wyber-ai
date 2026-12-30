import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadTeam } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { continuumReady } from '@/lib/desk/continuum'
import type { Run } from '@/lib/desk/research'
import ResearchClient from './ResearchClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Lead research — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskResearchPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  if (!seesAll(user)) redirect('/desk')
  let team: { email: string; name: string }[] = []
  let runs: Run[] = []
  let error: string | null = null
  try {
    team = await loadTeam(admin)
    const r = await admin.from('desk_research_runs').select('*').order('created_at', { ascending: false }).limit(30)
    if (r.error) throw new Error(r.error.message)
    runs = (r.data ?? []) as Run[]
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  const ready = { apollo: !!process.env.APOLLO_API_KEY, apify: !!process.env.APIFY_API_TOKEN, finder: continuumReady() }
  return <ResearchClient user={user} team={team} runs={runs} ready={ready} loadError={error} />
}
