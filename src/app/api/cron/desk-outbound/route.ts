import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { continuumReady } from '@/lib/desk/continuum'
import { syncOptOuts, syncReplies } from '@/lib/desk/outbound'
import { collectRuns } from '@/lib/desk/research'
import { draftDue } from '@/lib/desk/agent'
import { escalate } from '@/lib/desk/escalate'
import type { Admin } from '@/lib/desk/server'

export const maxDuration = 300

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
  try { out.drafts = await draftDue(admin) } catch (e) { out.draftError = e instanceof Error ? e.message : 'failed' }
  try { out.escalations = await escalate(admin) } catch (e) { out.escalationError = e instanceof Error ? e.message : 'failed' }
  return NextResponse.json(out)
}
