// The rules of a sequence: what its steps may be, when each falls due, what starts it and what ends it. Pure: no I/O.

import { PLAYS } from './plays'
import { doNotCall } from './rules'

export const KINDS = ['call', 'email', 'whatsapp', 'task'] as const
export type Kind = (typeof KINDS)[number]
export const KIND_LABEL: Record<Kind, string> = { call: 'Call', email: 'Email', whatsapp: 'WhatsApp', task: 'Task' }
export interface CadenceStep { day: number; kind: Kind; subject: string; body: string }
export interface Sequence { id: string; name: string; trigger: string; steps: CadenceStep[]; active: boolean }

/** What can start a sequence by itself: a call outcome or a stage, named as the single emails already are. */
export const TRIGGERS: { key: string; label: string }[] = [
  { key: 'manual', label: 'Only when added by hand' },
  ...PLAYS.filter(p => p.key.startsWith('outcome_') || p.key.startsWith('stage_'))
    .map(p => ({ key: p.key, label: `${p.key.startsWith('outcome_') ? 'Call' : 'Stage'}: ${p.label}` })),
]

/** A sequence a team lead wrote, checked. */
export function readCadence(v: unknown): CadenceStep[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 12) return null
  const out: CadenceStep[] = []
  for (const x of v) {
    const s = (x ?? {}) as Record<string, unknown>
    const step = { day: Number(s.day), kind: String(s.kind) as Kind, subject: String(s.subject ?? '').trim().slice(0, 200), body: String(s.body ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000) }
    if (!Number.isInteger(step.day) || step.day < 0 || step.day > 365 || !(KINDS as readonly string[]).includes(step.kind)) return null
    if (step.kind === 'email' && (!step.subject || !step.body)) return null
    if (out.length && step.day < out[out.length - 1].day) return null
    out.push(step)
  }
  return out
}

/** Step days count from the day the lead was added. A step that is already late falls due now. */
export function dueAt(startedAt: string, step: CadenceStep, now: Date): string {
  return new Date(Math.max(new Date(startedAt).getTime() + step.day * 86_400_000, now.getTime())).toISOString()
}

const ENDING = ['replied', 'meeting_booked', 'met', 'proposal', 'won', 'lost']

/** Why a running sequence must stop for this lead, or null. */
export function stopReason(lead: { stage: string; tags?: string[] | null; notes?: string | null; lost_reason?: string | null }, startStage: string | null): string | null {
  if (doNotCall(lead)) return 'Asked not to be contacted'
  if (lead.stage !== startStage && ENDING.includes(lead.stage)) return lead.stage === 'replied' ? 'They replied' : `Moved to ${lead.stage.replace('_', ' ')}`
  return null
}

const email = (day: number, subject: string, body: string): CadenceStep => ({ day, kind: 'email', subject, body: `Hi {{first_name}},\n\n${body}\n\n{{sdr_name}}\nWyberAi` })
const manual = (day: number, kind: Kind, body = ''): CadenceStep => ({ day, kind, subject: '', body })

/** Ready-made sequences a team lead can add and then rewrite. */
export const STARTERS: Omit<Sequence, 'id' | 'active'>[] = [
  { name: 'New lead: call and email', trigger: 'manual', steps: [
    manual(0, 'call', 'Ask what they want built and how they do it today.'),
    email(0, 'Software built around how {{company}} works', 'We build websites, apps and custom software for businesses. Is there a task at {{company}} your team still does by hand or in spreadsheets?'),
    manual(2, 'call'),
    manual(3, 'whatsapp', 'Hi {{first_name}}, {{sdr_name}} from WyberAi. Are you looking for any software work, like an app or a website?'),
    manual(5, 'call'),
    email(8, 'Should I close your file?', 'I have not heard back, so this is my last note for now. If an app or website for {{company}} becomes a priority, reply here.'),
  ] },
  { name: 'After a conversation: follow up', trigger: 'outcome_connected', steps: [
    email(0, 'Following our call', 'Thank you for your time on the phone. I will send what we would build and what it involves. If I have misunderstood anything, reply and tell me.'),
    manual(2, 'call', 'Did the note make sense? Agree a time for a longer call.'),
    manual(5, 'whatsapp', 'Hi {{first_name}}, any questions on what I sent?'),
    manual(8, 'call'),
  ] },
  { name: 'No answer: try again', trigger: 'outcome_no_answer', steps: [
    email(0, 'Tried to call you', 'I tried your phone about software for {{company}} and missed you. What time suits you?'),
    manual(1, 'call'), manual(3, 'call'),
    manual(4, 'whatsapp', 'Hi {{first_name}}, {{sdr_name}} from WyberAi. I tried calling. When is a good time?'),
    manual(7, 'call'),
  ] },
  { name: 'Nurture: not now', trigger: 'stage_nurture', steps: [
    email(30, 'Checking back', 'You said this was not the right time. Has anything changed for {{company}}?'),
    manual(45, 'call'),
    email(75, 'One more check', 'If a website, app or internal tool is on your list this quarter, reply and I will set up a short call.'),
  ] },
]
