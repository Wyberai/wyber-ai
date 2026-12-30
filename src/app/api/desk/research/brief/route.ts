import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { briefLead } from '@/lib/desk/research'

export const maxDuration = 60

/** Research one lead from its website. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const lead = await loadLead(admin, user, String(body.leadId ?? ''))
  if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
  try {
    const problem = await briefLead(admin, lead)
    if (problem) return NextResponse.json({ error: problem }, { status: 409 })
    return NextResponse.json({ lead: await loadLead(admin, user, lead.id) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Research failed' }, { status: 502 })
  }
}
