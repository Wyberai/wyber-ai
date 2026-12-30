// The emails of the sales desk: one for every lead stage and every call outcome. Each "play" is one or more emails
// with a delay between them, and becomes one sequence in Continuum. A team lead can rewrite any of them on the
// Outbound page; these are the starting words. Pure: no I/O.

import type { Outcome } from './rules'
import { meetingTime } from './when'
import type { Stage } from '@/lib/crm/stages'

export type Mode = 'off' | 'ask' | 'auto'
export interface Step { delay_days: number; subject: string; body: string }
export interface Play { key: string; label: string; when: string; steps: Step[]; whatsapp: string; mode?: Mode }

const SIGN = '\n\n{{sdr_name}}\nWyberAi'
const step = (delay_days: number, subject: string, body: string): Step => ({ delay_days, subject, body: `Hi {{first_name}},\n\n${body}${SIGN}` })

export const PLAYS: Play[] = [
  {
    // Sends by itself unless a team lead changes it: the person has asked, and minutes matter.
    key: 'info_request', label: 'Asked for information', when: 'The moment someone asks to know more. Sends by itself, at any hour, any day.', mode: 'auto',
    whatsapp: 'Hi {{first_name}}, {{sdr_name}} from WyberAi. You wanted to know more about what we build. What would you like {{company}} to stop doing by hand?',
    steps: [step(0, 'What we build, as you asked', 'Here is what we do.\n\nWe build custom web and mobile software for businesses: order handling, stock, invoicing, customer portals and internal tools that replace spreadsheets.\n\nBefore any build we write down what the software will do, screen by screen, with a price and a date.\n\nPick a time for a short call here: https://cal.com/wyberai/wyber-ai-build-consultation\n\nOr reply with the one task you would most like off your team\'s plate.')],
  },
  {
    key: 'stage_new', label: 'New lead: first contact', when: 'A lead nobody has spoken to yet. Four emails over 12 days; stops on reply.',
    whatsapp: 'Hi {{first_name}}, {{sdr_name}} from WyberAi. We build custom web and mobile software for businesses. Is there a task at {{company}} your team still does by hand or in spreadsheets?',
    steps: [
      step(0, 'Software built around how {{company}} works', '{{icebreaker}}\n\nWe build custom web and mobile software: order handling, stock, invoicing, customer portals and the internal tools that otherwise live in spreadsheets.\n\nIs there one task at {{company}} that your team still does twice, or by hand?'),
      step(3, 'The spreadsheet that runs the business', 'Most companies we speak to have one spreadsheet or WhatsApp group that everything depends on. It works until two people edit it, or the one who understands it is away.\n\nIf you have one of those, a 20 minute call is enough to say what it would take to replace it. Worth doing?'),
      step(4, 'What you would get before paying for a build', 'Before any build we write down what the software will do, screen by screen, with a price and a date. You can take that away and decide.\n\nShall I set up a short call to scope yours?'),
      step(5, 'Should I close your file?', 'I have not heard back, so this is my last note for now. If software for {{company}} becomes a priority, reply to this email and I will pick it up.'),
    ],
  },
  {
    key: 'outcome_connected', label: 'Call connected', when: 'Right after a conversation.',
    whatsapp: 'Hi {{first_name}}, good speaking just now. I will send over a short summary. Anything I missed, tell me here.',
    steps: [step(0, 'Following our call', 'Thank you for your time on the phone.\n\nThe next step is a short note from me on what we would build and what it involves. If I have misunderstood anything, or someone else should see it, reply and tell me.')],
  },
  {
    key: 'outcome_no_answer', label: 'No answer', when: 'The phone rang out.',
    whatsapp: 'Hi {{first_name}}, {{sdr_name}} from WyberAi. I tried calling about software for {{company}}. When is a good time?',
    steps: [step(0, 'Tried to call you', 'I tried your phone just now about software for {{company}} and missed you.\n\nWhat time suits you? Or reply with the one task you would most like off your team\'s plate and I will come prepared.')],
  },
  {
    key: 'outcome_busy', label: 'Busy', when: 'The line was busy, or they could not talk.',
    whatsapp: 'Hi {{first_name}}, I caught you at a busy moment. What time today or tomorrow works for a 10 minute call?',
    steps: [step(0, 'A better time to talk', 'I caught you at a busy moment. Reply with a time that works, even ten minutes, and I will call then.')],
  },
  {
    key: 'outcome_voicemail', label: 'Left voicemail', when: 'After leaving a message.',
    whatsapp: 'Hi {{first_name}}, I left you a voicemail about software for {{company}}. Happy to chat here if that is easier.',
    steps: [step(0, 'The message I left you', 'I left you a voicemail. In short: we build custom software for businesses, and I wanted to ask whether {{company}} has work that is still done by hand.\n\nA one line reply is fine.')],
  },
  {
    key: 'outcome_wrong_number', label: 'Wrong number', when: 'The number on file is not theirs.',
    whatsapp: '',
    steps: [step(0, 'Which number reaches you?', 'I tried to call you, but the number I have is not yours. If a call about software for {{company}} is welcome, could you reply with the right one? If it is not, no action is needed.')],
  },
  {
    key: 'stage_contacted', label: 'Contacted', when: 'You have reached them; no interest shown yet.',
    whatsapp: 'Hi {{first_name}}, following up from {{sdr_name}} at WyberAi. Is software for {{company}} something to look at now, or later?',
    steps: [step(2, 'Now or later?', 'Following up on my earlier note. Is this something to look at now, later, or not at all? Any of the three answers helps me.')],
  },
  {
    key: 'stage_replied', label: 'Replied', when: 'They wrote back; get the meeting.',
    whatsapp: 'Hi {{first_name}}, thanks for replying. Which two times this week suit a 20 minute call?',
    steps: [step(0, 'Finding a time', 'Thank you for writing back. Send me two times that suit you for a 20 minute call and I will confirm one.\n\nIt helps to have to hand how the work is done today and who does it.')],
  },
  {
    key: 'stage_meeting_booked', label: 'Meeting booked', when: 'As soon as the meeting is set.',
    whatsapp: 'Hi {{first_name}}, confirming our meeting{{meeting_time}}. See you then.',
    steps: [step(0, 'Our meeting{{meeting_time}}', 'This is to confirm our meeting{{meeting_time}}.\n\nThree things make it useful: how the work is done today, who uses it, and what a good result looks like to you. If the time no longer works, reply and we will move it.')],
  },
  {
    key: 'stage_met', label: 'Met', when: 'After the meeting.',
    whatsapp: 'Hi {{first_name}}, thank you for the meeting. The written scope is next.',
    steps: [step(0, 'Thank you for the meeting', 'Thank you for walking us through how {{company}} works.\n\nNext we write up what we would build, screen by screen, with price and timeline. If anything else should be in it, send it now.')],
  },
  {
    key: 'stage_proposal', label: 'Proposal', when: 'The proposal is with them. Three emails over a week.',
    whatsapp: 'Hi {{first_name}}, have you had a chance to read the proposal? Happy to go through it.',
    steps: [
      step(0, 'Your proposal', 'The proposal for {{company}} is with you. Read the scope first: if something your team needs is missing from it, that matters more than the price.'),
      step(3, 'Questions on the proposal', 'Any questions on scope, price or timeline? We can also start with a smaller first part if that is easier to approve.'),
      step(4, 'Where does the proposal stand?', 'Where has the proposal got to? If someone else needs to approve it, I am happy to take them through it.'),
    ],
  },
  {
    key: 'stage_won', label: 'Won', when: 'They said yes.',
    whatsapp: 'Hi {{first_name}}, great to be working together. I will send the next steps today.',
    steps: [step(0, 'Getting started', 'Good to be working with {{company}}.\n\nWe will set a kickoff time, agree who on your side answers questions, and share the first screens for you to react to. Which days suit you for the kickoff?')],
  },
  {
    key: 'stage_lost', label: 'Lost', when: 'They decided against it.',
    whatsapp: '',
    steps: [step(0, 'Thank you for considering us', 'Understood, and thank you for hearing us out. I will not chase. If things change, reply to this email.')],
  },
  {
    key: 'stage_nurture', label: 'Nurture', when: 'Not now. Two emails, 45 days apart.',
    whatsapp: 'Hi {{first_name}}, {{sdr_name}} from WyberAi. You asked us to check back. Is now a better time?',
    steps: [
      step(30, 'Checking back', 'You said the timing was not right. Has anything changed? If the same task still costs your team time, we can scope it in one call.'),
      step(45, 'Still on your list?', 'A short check: is software for {{company}} still on your list for this year?'),
    ],
  },
]

export const PLAY = new Map(PLAYS.map(p => [p.key, p]))

/**
 * Which email follows what just happened. A move of stage matters more than how the call went, and nothing is
 * ever sent to someone who asked not to be contacted.
 */
export function playFor(e: { outcome?: Outcome | null; newStage?: Stage | null }): string | null {
  if (e.outcome === 'do_not_call') return null
  // Speaking to a new lead moves them to "contacted" by itself; the call is the thing to follow up.
  if (e.newStage && !(e.newStage === 'contacted' && e.outcome)) return `stage_${e.newStage === 'new' ? 'new' : e.newStage}`
  return e.outcome ? `outcome_${e.outcome}` : null
}

export interface Vars { first_name: string; company: string; sdr_name: string; need: string; meeting_time: string; icebreaker: string }

export function varsFor(lead: { name: string; company: string | null; need?: string | null; phone?: string | null; country?: string | null; next_action_at?: string | null; research?: { icebreaker?: string } | null }, sdrName: string): Vars {
  const at = lead.next_action_at
  // These go into the email's HTML as they are, and some come from outside (a website, an uploaded list).
  const clean = (s: string) => s.replace(/[<>]/g, '')
  const vars = {
    first_name: (lead.name ?? '').trim().split(/\s+/)[0] || 'there',
    company: lead.company?.trim() || 'your company',
    sdr_name: sdrName,
    need: lead.need ?? '',
    meeting_time: at ? ` on ${meetingTime(at, lead)}` : '',
    icebreaker: lead.research?.icebreaker?.trim() || 'I am writing because you run a business that may have work still done by hand.',
  }
  return Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, clean(v)])) as unknown as Vars
}

export const fill = (text: string, vars: Partial<Vars>): string => text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? String(vars[k as keyof Vars]) : m))

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Plain-looking HTML with the opt-out link. Continuum fills the {{…}} values when it sends. */
export function stepContent(s: Step): { subject: string; html_body: string; text_body: string } {
  const paras = esc(s.body).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')
  return {
    subject: s.subject,
    html_body: `<html><body>${paras}<p style="font-size:12px;color:#777">If you would rather not hear from us, <a href="{{unsubscribe_url}}">unsubscribe</a>.</p></body></html>`,
    text_body: `${s.body}\n\nUnsubscribe: {{unsubscribe_url}}`,
  }
}

/** A team lead's rewrite, checked. */
export function readSteps(v: unknown): Step[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 6) return null
  const out = v.map(x => {
    const s = (x ?? {}) as Record<string, unknown>
    return { delay_days: Math.round(Number(s.delay_days)), subject: String(s.subject ?? '').trim().slice(0, 200), body: String(s.body ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000) }
  })
  return out.every(s => s.delay_days >= 0 && s.delay_days <= 365 && s.subject && s.body) ? out : null
}
