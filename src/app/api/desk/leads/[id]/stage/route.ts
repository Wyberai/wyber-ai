import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { planMove } from '@/lib/desk/rules'
import { playFor } from '@/lib/desk/plays'
import { followUp, stopEmails } from '@/lib/desk/outbound'
import { tellLeads } from '@/lib/desk/team'
import { enrollByTrigger } from '@/lib/desk/cadence'

/** Move a lead along the pipeline, or (team lead) set what the deal is worth. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const lead = await loadLead(admin, user, (await params).id)
  if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
  const r = planMove(lead, await req.json().catch(() => ({})) as Record<string, unknown>, user)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })
  const { data, error } = await admin.from('crm_contacts').update(r.patch).eq('id', lead.id).select('*').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'system', summary: r.summary, by: user.email })
  if (r.patch.stage === 'meeting_booked') await tellLeads(admin, data, `Meeting booked: ${data.name}`, `Booked by ${user.name}.`)
  let email = null
  if (r.patch.stage) {
    await stopEmails(admin, lead.id).catch(() => {})
    // Moving back to "new" on the board is a correction, not a reason to write to them.
    if (data.stage !== 'new') {
      const trigger = playFor({ newStage: data.stage })
      if (!await enrollByTrigger(admin, data, trigger, user.email)) email = await followUp(admin, data, trigger, user)
    }
  }
  return NextResponse.json({ lead: data, email })
}
