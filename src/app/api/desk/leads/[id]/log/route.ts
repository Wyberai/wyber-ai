import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { planCall } from '@/lib/desk/rules'

/** Log a call ({ outcome, note, ... }) or a plain note ({ kind: 'note', note }). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const lead = await loadLead(admin, user, (await params).id)
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>

  let activity: Record<string, unknown>
  let patch: Record<string, unknown> | null = null
  if (body.kind === 'note') {
    const note = String(body.note ?? '').trim().slice(0, 1000)
    if (!note) return NextResponse.json({ error: 'Write something first' }, { status: 400 })
    activity = { kind: 'note', summary: note }
  } else {
    const plan = planCall(lead, body, user)
    if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: 400 })
    activity = { ...plan.activity }
    patch = plan.patch
  }

  // The lead changes first: a "do not call" must never be lost because the history line failed to save.
  let updated = lead
  if (patch) {
    const { data, error } = await admin.from('crm_contacts').update(patch).eq('id', lead.id).select('*').single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    updated = data
  }
  const { data, error } = await admin.from('crm_activities').insert({ ...activity, contact_id: lead.id, by: user.email })
    .select('id, created_at, kind, summary, by, outcome, duration_min').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ activity: data, lead: updated })
}
