import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { readCadence, STARTERS, TRIGGERS } from '@/lib/desk/cadence-rules'
import { completeStep, enroll, enrollMany, loadSequences, stopEnrollments } from '@/lib/desk/cadence'

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** Add or stop a lead's sequence and tick off a step (anyone, on their own leads); write sequences (team lead). */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return bad('Unauthorized', 401)
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const action = String(body.action ?? '')

  if (action === 'enroll' || action === 'stop' || action === 'done') {
    const lead = await loadLead(admin, user, String(body.leadId ?? ''))
    if (!lead) return bad('Not found', 404)
    if (action === 'stop') { await stopEnrollments(admin, lead.id, `Stopped by ${user.name}`); return NextResponse.json({ ok: true }) }
    if (action === 'done') {
      // A call step is finished by logging the call, so the history always says what happened.
      return await completeStep(admin, lead.id, ['whatsapp', 'task']) ? NextResponse.json({ ok: true }) : bad('Nothing to tick off. Log the call for a call step.')
    }
    const seq = (await loadSequences(admin)).find(s => s.id === body.sequenceId)
    if (!seq) return bad('Unknown sequence')
    return await enroll(admin, lead, seq, user.email) ? NextResponse.json({ ok: true }) : bad('This lead cannot be added: the sequence is off or they asked not to be contacted.')
  }

  if (!seesAll(user)) return bad('Unauthorized', 401)
  if (action === 'bulk') {
    const ids = Array.isArray(body.leadIds) ? body.leadIds.map(String).slice(0, 200) : []
    const seq = (await loadSequences(admin)).find(s => s.id === body.sequenceId)
    if (!seq?.active) return bad('Pick a sequence that is switched on')
    const leads = []
    for (const id of ids) { const lead = await loadLead(admin, user, id); if (lead) leads.push(lead) }
    return NextResponse.json(await enrollMany(admin, leads, seq, user.email))
  }
  if (action === 'starter') {
    const starter = STARTERS.find(s => s.name === body.name)
    if (!starter) return bad('Unknown sequence')
    const all = await loadSequences(admin)
    if (all.some(s => s.name === starter.name)) return bad('It is already in your list')
    // Added switched off, so nothing starts before the words have been read.
    const { error } = await admin.from('desk_sequences').insert({ ...starter, active: false })
    return error ? bad(error.message, 500) : NextResponse.json({ ok: true })
  }
  if (action === 'save') {
    const name = String(body.name ?? '').trim().slice(0, 120)
    const steps = readCadence(body.steps)
    const trigger = String(body.trigger ?? 'manual')
    if (!name) return bad('Give it a name')
    if (!steps) return bad('Check the steps: days go in order, and each email needs a subject and words')
    if (!TRIGGERS.some(t => t.key === trigger)) return bad('Unknown trigger')
    const row = { name, steps, trigger, active: body.active === true }
    const { error } = body.id
      ? await admin.from('desk_sequences').update(row).eq('id', String(body.id))
      : await admin.from('desk_sequences').insert(row)
    if (error) return bad(/duplicate|unique/i.test(error.message) ? 'Another switched-on sequence already starts from that. Switch it off first.' : error.message, 500)
    return NextResponse.json({ ok: true })
  }
  return bad('Unknown action')
}
