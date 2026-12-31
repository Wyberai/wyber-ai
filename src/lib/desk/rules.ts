// Rules of the sales desk: who sees which lead, what may be edited, and what logging a call changes. Pure: no I/O.

import { normalizeEmail, normalizePhone, type Contact } from '@/lib/crm/contact'
import { DNC_TAG, isOptedOut } from '@/lib/crm/patch'
import { isStage, STAGE_LABEL, type Stage } from '@/lib/crm/stages'

export type Role = 'admin' | 'lead' | 'sdr'
export interface DeskUser { email: string; name: string; role: Role }

export interface DeskLead extends Contact {
  owner_email: string | null
  need: string | null
  current_process: string | null
  platform: string | null
  budget_band: string | null
  timeline: string | null
  decision_maker: string | null
  website?: string | null
  enquired_at?: string | null
  answered_at?: string | null
  enquiry?: string | null
  email_status?: string | null
  research?: { summary: string; ideas: string[]; icebreaker: string } | null
}

/**
 * Someone who signed up to use the app and has not asked for anything to be built. They are not a sales lead, so
 * they stay out of call lists, sequences and bulk email until they get in touch or a person moves them on.
 */
export const isAppUser = (l: { source: string; stage: string; enquired_at?: string | null }): boolean =>
  !!l.source?.startsWith('signup') && l.stage === 'new' && !l.enquired_at

export interface DeskActivity {
  id: number
  created_at: string
  kind: string
  summary: string
  by: string | null
  outcome: string | null
  duration_min: number | null
}

export const OUTCOMES = ['connected', 'no_answer', 'busy', 'voicemail', 'wrong_number', 'do_not_call'] as const
export type Outcome = (typeof OUTCOMES)[number]
export const OUTCOME_LABEL: Record<Outcome, string> = {
  connected: 'Connected', no_answer: 'No answer', busy: 'Busy', voicemail: 'Left voicemail', wrong_number: 'Wrong number', do_not_call: 'Do not call',
}

export const PLATFORMS = ['Web', 'Mobile', 'Web and mobile', 'Not sure yet'] as const
export const BUDGETS = ['Under $5k', '$5k to $15k', '$15k to $50k', 'Over $50k'] as const
export const TIMELINES = ['Right away', 'Within 3 months', '3 to 6 months', 'Just exploring'] as const

/** An SDR moves a lead up to a booked meeting, or parks or closes it as lost. Everything after the meeting is the team lead's call. */
export const SDR_STAGES: readonly Stage[] = ['new', 'contacted', 'replied', 'meeting_booked', 'nurture', 'lost']

/** Team leads and admins see every lead; an SDR only the ones assigned to them. */
export const seesAll = (u: DeskUser): boolean => u.role !== 'sdr'
export const canSee = (u: DeskUser, lead: { owner_email: string | null }): boolean =>
  seesAll(u) || (!!lead.owner_email && lead.owner_email.toLowerCase() === u.email)

export const doNotCall = (lead: { tags?: string[] | null; notes?: string | null; lost_reason?: string | null }): boolean => isOptedOut(lead)

const clean = (v: unknown, max: number): string | null => {
  if (v === null || v === undefined) return null
  return String(v).replace(/\s+/g, ' ').trim().slice(0, max) || null
}

/** A date from the browser, or null for empty. undefined means it could not be read. */
function when(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

type Result<T> = ({ ok: true } & T) | { ok: false; error: string }

const TEXT_FIELDS = [
  ['name', 120], ['company', 120], ['title', 120], ['country', 60], ['need', 500], ['current_process', 500], ['decision_maker', 120], ['next_action', 160],
] as const
const CHOICE_FIELDS = [['platform', PLATFORMS], ['budget_band', BUDGETS], ['timeline', TIMELINES]] as const

/** The details form on a lead. Only the fields listed here can change; owner, value, source and tags cannot. */
export function detailsPatch(body: Record<string, unknown>, now: Date = new Date()): Result<{ patch: Record<string, unknown> }> {
  const patch: Record<string, unknown> = {}
  for (const [k, max] of TEXT_FIELDS) if (k in body) patch[k] = clean(body[k], max)
  if ('name' in patch && !patch.name) return { ok: false, error: 'Name cannot be empty' }
  for (const [k, allowed] of CHOICE_FIELDS) {
    if (!(k in body)) continue
    const v = clean(body[k], 60)
    if (v && !(allowed as readonly string[]).includes(v)) return { ok: false, error: `Unknown value for ${k.replace('_', ' ')}` }
    patch[k] = v
  }
  if ('email' in body) {
    const raw = clean(body.email, 120)
    const e = normalizeEmail(raw)
    if (raw && !e) return { ok: false, error: 'That email does not look right' }
    patch.email = e
  }
  if ('phone' in body) { const raw = clean(body.phone, 30); patch.phone = raw; patch.phone_norm = normalizePhone(raw) }
  if ('next_action_at' in body) {
    const at = when(body.next_action_at)
    if (at === undefined) return { ok: false, error: 'That date does not look right' }
    patch.next_action_at = at
  }
  if (!Object.keys(patch).length) return { ok: false, error: 'Nothing to change' }
  patch.updated_at = now.toISOString()
  return { ok: true, patch }
}

export interface CallPlan {
  activity: { kind: 'call' | 'note'; summary: string; outcome: Outcome | null; duration_min: number | null }
  patch: Record<string, unknown>
}

/** What saving a call writes: one history entry, and the changes to the lead. */
export function planCall(lead: DeskLead, body: Record<string, unknown>, user: DeskUser, now: Date = new Date()): Result<CallPlan> {
  const outcome = String(body.outcome ?? '') as Outcome
  if (!(OUTCOMES as readonly string[]).includes(outcome)) return { ok: false, error: 'Pick an outcome' }
  if (doNotCall(lead)) return { ok: false, error: 'This person asked not to be called. Do not call them.' }

  const note = clean(body.note, 1000)
  if (outcome === 'connected' && !note) return { ok: false, error: 'Write what was said' }

  let duration: number | null = null
  if (body.duration_min !== undefined && body.duration_min !== null && body.duration_min !== '') {
    const n = Number(body.duration_min)
    if (!Number.isInteger(n) || n < 0 || n > 600) return { ok: false, error: 'Minutes must be a whole number up to 600' }
    duration = n
  }

  const at = when(body.next_action_at)
  if (at === undefined) return { ok: false, error: 'That date does not look right' }
  const next = clean(body.next_action, 160)

  const iso = now.toISOString()
  const patch: Record<string, unknown> = { last_touch_at: iso, updated_at: iso }
  const lines: string[] = [note ?? OUTCOME_LABEL[outcome]]

  if (outcome === 'do_not_call') {
    patch.tags = [...new Set([...(lead.tags ?? []), DNC_TAG])]
    patch.next_action = 'Asked not to be called. Do not contact.'
    patch.next_action_at = null
  } else {
    patch.next_action = next
    patch.next_action_at = at
    const asked = body.stage && body.stage !== lead.stage ? body.stage : null
    if (asked !== null) {
      if (!isStage(asked)) return { ok: false, error: 'Unknown stage' }
      if (user.role === 'sdr' && !SDR_STAGES.includes(asked)) return { ok: false, error: 'Ask your team lead to move it to that stage' }
    }
    // Speaking to a new lead is what "contacted" means, so it moves on its own.
    const stage: Stage | null = asked ?? (outcome === 'connected' && lead.stage === 'new' ? 'contacted' : null)
    if (stage) {
      patch.stage = stage
      patch.closed_at = stage === 'won' || stage === 'lost' ? iso : null
      lines.push(`Stage: ${STAGE_LABEL[lead.stage]} → ${STAGE_LABEL[stage]}`)
    }
  }
  return { ok: true, activity: { kind: 'call', summary: lines.join(' · '), outcome, duration_min: duration }, patch }
}

/** A move on the pipeline board. An SDR keeps to their own stages; only a team lead or admin sets what a deal is worth. */
export function planMove(lead: DeskLead, body: Record<string, unknown>, user: DeskUser, now: Date = new Date()): Result<{ patch: Record<string, unknown>; summary: string }> {
  const iso = now.toISOString()
  const patch: Record<string, unknown> = {}
  const lines: string[] = []
  if (body.stage !== undefined && body.stage !== lead.stage) {
    const stage = body.stage
    if (!isStage(stage)) return { ok: false, error: 'Unknown stage' }
    if (user.role === 'sdr' && (!SDR_STAGES.includes(stage) || !SDR_STAGES.includes(lead.stage))) return { ok: false, error: 'Ask your team lead to move this one' }
    patch.stage = stage
    patch.closed_at = stage === 'won' || stage === 'lost' ? iso : null
    lines.push(`Stage: ${STAGE_LABEL[lead.stage]} → ${STAGE_LABEL[stage]}`)
  }
  if (body.value_usd !== undefined) {
    if (user.role === 'sdr') return { ok: false, error: 'Your team lead sets the deal value' }
    const v = Number(body.value_usd)
    if (!Number.isFinite(v) || v < 0 || v > 10_000_000) return { ok: false, error: 'That value does not look right' }
    patch.value_usd = Math.round(v)
    lines.push(`Deal value: $${Math.round(v).toLocaleString('en-US')}`)
  }
  if (!lines.length) return { ok: false, error: 'Nothing to change' }
  patch.updated_at = iso
  return { ok: true, patch, summary: lines.join(' · ') }
}
