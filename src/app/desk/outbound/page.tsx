import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { loadPlays, readiness } from '@/lib/desk/outbound'
import { BATCH, bulkEligible } from '@/lib/desk/bulk'
import BulkSend from './BulkSend'
import OutboundClient, { type PlayView } from './OutboundClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Outbound emails — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskOutboundPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  if (!seesAll(user)) redirect('/desk')
  const r = await readiness()
  let plays: PlayView[] = []
  let error: string | null = null
  try {
    plays = (await loadPlays(admin)).map(p => ({ key: p.key, label: p.label, when: p.when, mode: p.mode, steps: p.steps, whatsapp: p.whatsapp }))
  } catch (e) {
    error = e instanceof Error ? e.message : 'unknown error'
  }
  const status = { switchedOn: r.switchedOn, key: r.key, mailbox: r.mailbox?.username ?? null, sentToday: r.mailbox?.sentToday ?? 0, dailyLimit: r.mailbox?.dailyLimit ?? 0, problem: r.problem, testOnly: process.env.DESK_TEST_ONLY === 'true' }
  const eligible = await bulkEligible(admin).then(l => l.length, () => 0)
  return <OutboundClient user={user} status={status} plays={plays} loadError={error} bulk={<BulkSend eligible={eligible} batch={BATCH} ready={!r.problem} />} />
}
