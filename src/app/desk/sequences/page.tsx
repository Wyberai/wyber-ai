import type { Metadata } from 'next'
import { getDesk } from '@/lib/desk/server'
import { loadSequences, loadTasks, type Task } from '@/lib/desk/cadence'
import type { Sequence } from '@/lib/desk/cadence-rules'
import SequencesClient from './SequencesClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Sequences — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskSequencesPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let tasks: Task[] = []
  let sequences: Sequence[] = []
  let error: string | null = null
  try {
    sequences = await loadSequences(admin)
    tasks = await loadTasks(admin, user)
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <SequencesClient user={user} tasks={tasks} sequences={sequences} loadError={error} />
}
