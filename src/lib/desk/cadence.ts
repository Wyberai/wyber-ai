// Running sequences: adding leads, moving them on, sending the email steps and listing what an SDR has to do.
// Email steps send themselves; call, WhatsApp and task steps wait for a person.

import { dueAt, readCadence, stopReason, type CadenceStep, type Sequence } from './cadence-rules'
import { fill, varsFor } from './plays'
import { startPlay, type PlayState } from './outbound'
import { isAppUser, seesAll, type DeskLead, type DeskUser } from './rules'
import type { Admin } from './server'

export interface Enrollment { id: string; sequence_id: string; contact_id: string; step: number; due_at: string; status: string; start_stage: string | null; note: string | null; by: string | null; created_at: string }
export interface Task { id: string; contactId: string; name: string; company: string | null; phone: string | null; kind: CadenceStep['kind']; text: string; sequence: string; due_at: string; owner: string | null }

const RETRY_MS = 6 * 3600_000
/** One run of the schedule sends at most this many, so a big list goes out over hours and not in one burst. */
const PER_RUN = 40

export async function loadSequences(admin: Admin): Promise<Sequence[]> {
  const { data, error } = await admin.from('desk_sequences').select('*').order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Sequence[]).flatMap(s => { const steps = readCadence(s.steps); return steps ? [{ ...s, steps }] : [] })
}

export async function stopEnrollments(admin: Admin, contactId: string, why: string): Promise<void> {
  const { error } = await admin.from('desk_enrollments').update({ status: 'stopped', note: why }).eq('contact_id', contactId).eq('status', 'active')
  if (error) console.error('[desk/cadence] stop:', error.message)
}

/** Add one lead to a sequence, replacing whatever was running. False when it must not be contacted. */
export async function enroll(admin: Admin, lead: DeskLead, seq: Sequence, by: string, now: Date = new Date()): Promise<boolean> {
  if (!seq.active || stopReason(lead, lead.stage)) return false
  await stopEnrollments(admin, lead.id, `Replaced by ${seq.name}`)
  const { error } = await admin.from('desk_enrollments').insert({
    sequence_id: seq.id, contact_id: lead.id, step: 0, due_at: dueAt(now.toISOString(), seq.steps[0], now), status: 'active', start_stage: lead.stage, by, created_at: now.toISOString(),
  })
  if (error) throw new Error(error.message)
  return true
}

/** Start the sequence set for this call outcome or stage. Returns its name, or null when there is none. */
export async function enrollByTrigger(admin: Admin, lead: DeskLead, trigger: string | null, by: string, now: Date = new Date()): Promise<string | null> {
  if (!trigger) return null
  try {
    const seq = (await loadSequences(admin)).find(s => s.active && s.trigger === trigger)
    if (!seq) return null
    // Already going: another unanswered call must not send the lead back to the first step.
    // Nor may one that has just run its course start again from the top.
    const { data } = await admin.from('desk_enrollments').select('status, created_at').eq('contact_id', lead.id).eq('sequence_id', seq.id)
    const recent = now.getTime() - 30 * 86_400_000
    if (((data ?? []) as { status: string; created_at: string }[]).some(e => e.status === 'active' || (e.status === 'done' && Date.parse(e.created_at) > recent))) return seq.name
    return await enroll(admin, lead, seq, by, now) ? seq.name : null
  } catch (e) {
    // The call or move is already saved; a problem here must not make it look lost.
    console.error('[desk/cadence] trigger:', e instanceof Error ? e.message : e)
    return null
  }
}

async function advance(admin: Admin, e: Enrollment, seq: Sequence, now: Date): Promise<void> {
  const next = seq.steps[e.step + 1]
  const patch = next ? { step: e.step + 1, due_at: dueAt(e.created_at, next, now), note: null } : { status: 'done', note: null }
  const { error } = await admin.from('desk_enrollments').update(patch).eq('id', e.id)
  if (error) throw new Error(error.message)
}

/** A person did the step: a logged call finishes a call step; WhatsApp and tasks are ticked off. */
export async function completeStep(admin: Admin, contactId: string, kinds: CadenceStep['kind'][], now: Date = new Date()): Promise<boolean> {
  const { data } = await admin.from('desk_enrollments').select('*').eq('contact_id', contactId).eq('status', 'active').limit(1)
  const e = (data ?? [])[0] as Enrollment | undefined
  if (!e) return false
  const seq = (await loadSequences(admin)).find(s => s.id === e.sequence_id)
  const step = seq?.steps[e.step]
  if (!seq || !step || !kinds.includes(step.kind)) return false
  await advance(admin, e, seq, now)
  return true
}

/**
 * Sequences set to start from a stage pick up every lead that reaches it, however it got there: an upload, research,
 * the website form, a reply or a booking. Only leads that have an owner, and only those changed since the sequence was
 * made, so switching one on never writes to the old list by itself.
 */
export async function autoEnroll(admin: Admin, now: Date = new Date()): Promise<number> {
  let added = 0
  for (const seq of (await loadSequences(admin)).filter(s => s.active && s.trigger.startsWith('stage_'))) {
    const stage = seq.trigger.slice('stage_'.length)
    const since = (seq as Sequence & { created_at?: string }).created_at ?? now.toISOString()
    const { data, error } = await admin.from('crm_contacts').select('*').eq('stage', stage).gte(stage === 'new' ? 'created_at' : 'updated_at', since).order('created_at', { ascending: true }).limit(500)
    if (error) throw new Error(error.message)
    for (const lead of (data ?? []) as DeskLead[]) {
      if (!lead.owner_email || isAppUser(lead) || added >= 100) continue
      // Once only, and never over the top of another running sequence.
      const had = (await admin.from('desk_enrollments').select('sequence_id, status').eq('contact_id', lead.id)).data as { sequence_id: string; status: string }[] | null
      if (had?.some(e => e.status === 'active' || e.sequence_id === seq.id)) continue
      if (await enroll(admin, lead, seq, 'sequence', now)) added++
    }
  }
  return added
}

/** Add many leads at once. Those already in a sequence are left as they are. */
export async function enrollMany(admin: Admin, leads: DeskLead[], seq: Sequence, by: string, now: Date = new Date()): Promise<{ added: number; skipped: number }> {
  const out = { added: 0, skipped: 0 }
  for (const lead of leads) {
    const busy = (await admin.from('desk_enrollments').select('id').eq('contact_id', lead.id).eq('status', 'active').limit(1)).data?.length
    if (!busy && await enroll(admin, lead, seq, by, now)) out.added++
    else out.skipped++
  }
  return out
}

/** How each sequence has done: leads put through it, and how many answered or booked. */
export async function sequenceResults(admin: Admin): Promise<Record<string, { leads: number; replied: number; booked: number }>> {
  const out: Record<string, { leads: number; replied: number; booked: number }> = {}
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('desk_enrollments').select('sequence_id, note').order('created_at', { ascending: true }).range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const e of (data ?? []) as { sequence_id: string; note: string | null }[]) {
      const r = (out[e.sequence_id] ??= { leads: 0, replied: 0, booked: 0 })
      r.leads++
      if (e.note === 'They replied') r.replied++
      if (e.note === 'Moved to meeting booked') r.booked++
    }
    if (!data || data.length < 1000) return out
  }
}

/** A call step due today or earlier puts the lead in the call queue and the dialer. */
export function withSequenceCalls<T extends { id: string; next_action_at: string | null }>(leads: T[], tasks: Pick<Task, 'contactId' | 'kind' | 'due_at'>[]): T[] {
  const due = new Map(tasks.filter(t => t.kind === 'call').map(t => [t.contactId, t.due_at]))
  return leads.map(l => {
    const at = due.get(l.id)
    return at && (!l.next_action_at || Date.parse(at) < Date.parse(l.next_action_at)) ? { ...l, next_action_at: at } : l
  })
}

/** The schedule's part: stop what must stop, and send the email steps that are due. */
export async function runCadences(admin: Admin, now: Date = new Date()): Promise<{ sent: number; stopped: number; waiting: number }> {
  const out = { sent: 0, stopped: 0, waiting: 0 }
  const { data, error } = await admin.from('desk_enrollments').select('*').eq('status', 'active').lte('due_at', now.toISOString()).order('due_at', { ascending: true }).limit(500)
  if (error) throw new Error(error.message)
  const due = (data ?? []) as Enrollment[]
  if (!due.length) return out
  const sequences = new Map((await loadSequences(admin)).map(s => [s.id, s]))
  for (const e of due) {
    const seq = sequences.get(e.sequence_id)
    const step = seq?.steps[e.step]
    const lead = (await admin.from('crm_contacts').select('*').eq('id', e.contact_id).maybeSingle()).data as DeskLead | null
    const why = !lead ? 'Lead removed' : !seq?.active ? 'Sequence switched off' : !step ? 'Sequence was shortened' : stopReason(lead, e.start_stage)
    if (why || !lead || !seq || !step) {
      await admin.from('desk_enrollments').update({ status: 'stopped', note: why }).eq('id', e.id)
      out.stopped++
      continue
    }
    if (step.kind !== 'email' || out.sent >= PER_RUN) continue
    const key = `seq:${seq.id}:${e.step}`
    const saved = (await admin.from('desk_plays').select('sequences').eq('key', key).maybeSingle()).data as { sequences: Record<string, string> | null } | null
    const play: PlayState = { key, label: `${seq.name}, day ${step.day}`, when: '', whatsapp: '', mode: 'auto', steps: [{ delay_days: 0, subject: step.subject, body: step.body }], sequences: saved?.sequences ?? {} }
    const sender = (await admin.from('sales_team').select('name').eq('email', lead.owner_email ?? '').maybeSingle()).data as { name: string } | null
    let problem: string | null = null
    try {
      const r = await startPlay(admin, lead, key, { email: e.by ?? 'sequence', name: sender?.name ?? process.env.DESK_FROM_NAME ?? 'WyberAi', role: 'sdr' }, play)
      problem = r.ok ? null : r.error
    } catch (err) {
      problem = err instanceof Error ? err.message : 'Email could not be started'
    }
    // No address will never fix itself, so the rest of the sequence carries on without this email.
    if (!problem || !lead.email) { await advance(admin, e, seq, now); if (!problem) out.sent++ }
    else {
      await admin.from('desk_enrollments').update({ due_at: new Date(now.getTime() + RETRY_MS).toISOString(), note: problem.slice(0, 300) }).eq('id', e.id)
      out.waiting++
    }
  }
  return out
}

/** The call, WhatsApp and task steps due now, for this person's leads. */
export async function loadTasks(admin: Admin, user: DeskUser, now: Date = new Date()): Promise<Task[]> {
  const { data, error } = await admin.from('desk_enrollments').select('*').eq('status', 'active').lte('due_at', now.toISOString()).order('due_at', { ascending: true }).limit(1000)
  if (error) throw new Error(error.message)
  const sequences = new Map((await loadSequences(admin)).map(s => [s.id, s]))
  const due = ((data ?? []) as Enrollment[]).filter(e => { const s = sequences.get(e.sequence_id)?.steps[e.step]; return !!s && s.kind !== 'email' })
  const tasks: Task[] = []
  for (let i = 0; i < due.length; i += 200) {
    const batch = due.slice(i, i + 200)
    let q = admin.from('crm_contacts').select('*').in('id', batch.map(e => e.contact_id))
    if (!seesAll(user)) q = q.eq('owner_email', user.email)
    const leads = new Map((((await q).data ?? []) as DeskLead[]).map(l => [l.id, l]))
    for (const e of batch) {
      const lead = leads.get(e.contact_id)
      const seq = sequences.get(e.sequence_id)!
      const step = seq.steps[e.step]
      if (!lead || stopReason(lead, e.start_stage)) continue
      tasks.push({ id: e.id, contactId: lead.id, name: lead.name, company: lead.company, phone: lead.phone, kind: step.kind, text: fill(step.body, varsFor(lead, user.name)), sequence: seq.name, due_at: e.due_at, owner: lead.owner_email })
    }
  }
  return tasks
}
