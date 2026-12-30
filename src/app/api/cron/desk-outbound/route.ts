import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { continuumReady } from '@/lib/desk/continuum'
import { syncOptOuts, syncReplies } from '@/lib/desk/outbound'
import { collectRuns } from '@/lib/desk/research'
import { draftDue } from '@/lib/desk/agent'
import { escalate } from '@/lib/desk/escalate'
import { autoEnroll, runCadences } from '@/lib/desk/cadence'
import { callCost, callingReady } from '@/lib/desk/twilio'
import { plivoCost } from '@/lib/desk/plivo'
import type { Admin } from '@/lib/desk/server'

export const maxDuration = 300

/** The provider prices a call a little after it ends. */
async function fillCallCosts(admin: Admin): Promise<number> {
  const { data } = await admin.from('desk_calls').select('id, sid, provider, leg2').is('cost_usd', null).not('duration_s', 'is', null).limit(20)
  let filled = 0
  for (const c of (data ?? []) as { id: string; sid: string; provider?: string; leg2?: string | null }[]) {
    const cost = c.provider === 'plivo' ? await plivoCost([c.sid, ...(c.leg2 ? [c.leg2] : [])]) : callingReady() ? await callCost(c.sid) : null
    if (cost === null) continue
    await admin.from('desk_calls').update({ cost_usd: cost }).eq('id', c.id)
    filled++
  }
  return filled
}

// Every 5 minutes (vercel.json): bring in replies and finished lead searches. Drafts wait for an SDR; it sends nothing to a lead itself,
// except the information email a reply asks for.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const admin = createAdminClient() as Admin
  const out: Record<string, unknown> = {}
  try { out.searches = await collectRuns(admin) } catch (e) { out.searchError = e instanceof Error ? e.message : 'failed' }
  if (continuumReady()) {
    try { out.optOuts = await syncOptOuts(admin) } catch (e) { out.optOutError = e instanceof Error ? e.message : 'failed' }
    try { out.replies = await syncReplies(admin) } catch (e) { out.replyError = e instanceof Error ? e.message : 'failed' }
  }
  // After replies, so someone who just answered is not sent the next step.
  try { out.enrolled = await autoEnroll(admin) } catch (e) { out.enrolError = e instanceof Error ? e.message : 'failed' }
  try { out.sequences = await runCadences(admin) } catch (e) { out.sequenceError = e instanceof Error ? e.message : 'failed' }
  try { out.callCosts = await fillCallCosts(admin) } catch (e) { out.callCostError = e instanceof Error ? e.message : 'failed' }
  try { out.drafts = await draftDue(admin) } catch (e) { out.draftError = e instanceof Error ? e.message : 'failed' }
  try { out.escalations = await escalate(admin) } catch (e) { out.escalationError = e instanceof Error ? e.message : 'failed' }
  return NextResponse.json(out)
}
