import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadActivities, loadLead } from '@/lib/desk/server'
import { startPlay, stopEmails } from '@/lib/desk/outbound'
import { markAnswered } from '@/lib/desk/inbound'

export const maxDuration = 60

/** Start an email for one lead, or (stop: true) stop what is running. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const lead = await loadLead(admin, user, String(body.leadId ?? ''))
  if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
  try {
    if (body.stop) {
      const failed = await stopEmails(admin, lead.id)
      if (failed) return NextResponse.json({ error: 'Some emails could not be stopped. Stop them in Continuum.' }, { status: 502 })
      return NextResponse.json({ message: 'Emails to this lead are stopped' })
    }
    const r = await startPlay(admin, lead, String(body.play ?? ''), user)
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 })
    await markAnswered(admin, lead)
    return NextResponse.json({ message: r.message, activities: await loadActivities(admin, lead.id) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Nothing was sent' }, { status: 502 })
  }
}
