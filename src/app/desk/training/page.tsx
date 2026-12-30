import type { Metadata } from 'next'
import { getDesk, loadTeam, loadWork } from '@/lib/desk/server'
import { NO_TARGETS, SCRIPTS, type Scores, type Script, type Targets } from '@/lib/desk/training'
import type { WorkRow } from '@/lib/desk/work'
import { seesAll } from '@/lib/desk/rules'
import TrainingClient, { type Score } from './TrainingClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Training and targets — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskTrainingPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  let scripts: Script[] = SCRIPTS
  let targets: Targets = NO_TARGETS
  let team: { email: string; name: string }[] = []
  let rows: WorkRow[] = []
  let scores: Score[] = []
  let practised: Record<string, { tries: number; good: number }> = {}
  let error: string | null = null
  try {
    team = await loadTeam(admin)
    rows = await loadWork(admin, 8)
    const saved = new Map((((await admin.from('desk_scripts').select('key, body')).data ?? []) as { key: string; body: string }[]).map(s => [s.key, s.body]))
    scripts = SCRIPTS.map(s => ({ ...s, body: saved.get(s.key) ?? s.body }))
    const t = await admin.from('desk_targets').select('*').eq('id', 1).maybeSingle()
    if (t.error) throw new Error(t.error.message)
    targets = (t.data as Targets | null) ?? NO_TARGETS
    let q = admin.from('desk_scores').select('call_id, sdr, scores, comment, created_at').order('created_at', { ascending: false }).limit(50)
    if (!seesAll(user)) q = q.eq('sdr', user.email)
    scores = ((await q).data ?? []) as { call_id: string; sdr: string; scores: Scores; comment: string | null; created_at: string }[]
    const p = ((await admin.from('desk_practice').select('by, ok').order('created_at', { ascending: false }).limit(2000)).data ?? []) as { by: string; ok: boolean }[]
    practised = p.reduce<typeof practised>((all, x) => { const r = (all[x.by] ??= { tries: 0, good: 0 }); r.tries++; if (x.ok) r.good++; return all }, {})
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  return <TrainingClient user={user} scripts={scripts} targets={targets} team={team} rows={rows} scores={scores} practised={practised} loadError={error} />
}
