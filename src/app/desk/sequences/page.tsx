import type { Metadata } from 'next'
import { getDesk, loadLeads } from '@/lib/desk/server'
import { isAppUser, seesAll } from '@/lib/desk/rules'
import { loadSequences, loadTasks, sequenceResults, type Task } from '@/lib/desk/cadence'
import type { Sequence } from '@/lib/desk/cadence-rules'
import BulkAdd, { type BulkLead } from './BulkAdd'
import SequencesClient from './SequencesClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Sequences — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskSequencesPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let tasks: Task[] = []
  let sequences: Sequence[] = []
  let results: Awaited<ReturnType<typeof sequenceResults>> = {}
  let leads: BulkLead[] = []
  let error: string | null = null
  try {
    sequences = await loadSequences(admin)
    tasks = await loadTasks(admin, user)
    if (seesAll(user)) {
      results = await sequenceResults(admin)
      leads = (await loadLeads(admin, user)).filter(l => !['won', 'lost'].includes(l.stage) && !isAppUser(l)).map(l => ({ id: l.id, name: l.name, company: l.company, stage: l.stage, source: l.source }))
    }
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <SequencesClient results={results} bulk={seesAll(user) ? <BulkAdd leads={leads} sequences={sequences.filter(s => s.active).map(s => ({ id: s.id, name: s.name }))} /> : null} user={user} tasks={tasks} sequences={sequences} loadError={error} />
}
