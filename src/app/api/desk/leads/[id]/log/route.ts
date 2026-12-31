import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { planCall, type Outcome } from '@/lib/desk/rules'
import { playFor } from '@/lib/desk/plays'
import { followUp, stopEmails, suppress } from '@/lib/desk/outbound'
import { INFO_PLAY, markAnswered } from '@/lib/desk/inbound'
import { tellLeads } from '@/lib/desk/team'
import { completeStep, enrollByTrigger, stopEnrollments } from '@/lib/desk/cadence'
import { meetingTime } from '@/lib/desk/when'
import type { Stage } from '@/lib/crm/stages'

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
  if (data.kind !== 'call') return NextResponse.json({ activity: data, lead: updated })

  // Trying to reach them is an answer, so the clock stops.
  await markAnswered(admin, updated)
  const outcome = data.outcome as Outcome
  const newStage = patch && patch.stage !== undefined ? patch.stage as Stage : null
  if (outcome === 'do_not_call') {
    await stopEnrollments(admin, lead.id, 'Asked not to be contacted')
    const warning = await suppress(admin, updated).then(() => null, () => 'Saved, but Continuum could not be told. Remove them there too.')
    return NextResponse.json({ activity: data, lead: updated, warning })
  }
  // Once they have spoken to us or the lead has moved, the emails written for where they were must stop.
  if (outcome === 'connected' || newStage) await stopEmails(admin, lead.id).catch(() => {})
  // "Send details" means now. A booked meeting's confirmation still matters more.
  if (newStage === 'meeting_booked') await tellLeads(admin, updated, `Meeting booked: ${updated.name}`, `Booked by ${user.name}${updated.next_action_at ? ` for ${meetingTime(updated.next_action_at, updated)}` : ''}.`)
  const asked = body.next_action === 'Send details' && newStage !== 'meeting_booked'
  const trigger = playFor({ outcome, newStage })
  await completeStep(admin, lead.id, ['call']).catch(() => false)
  // A sequence set for this replaces the single email, so nobody gets both.
  const sequence = asked ? null : await enrollByTrigger(admin, updated, trigger, user.email)
  if (outcome === 'connected' && !sequence) await stopEnrollments(admin, lead.id, 'Spoke to them')
  const email = sequence ? null : await followUp(admin, updated, asked ? INFO_PLAY : trigger, user)
  const warning = asked && !updated.email ? 'Saved. There is no email address, so no details were sent.' : undefined
  return NextResponse.json({ activity: data, lead: updated, email, sequence, warning })
}
