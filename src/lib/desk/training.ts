// What a new SDR learns and how their calls are marked. The words here are the starting point; a team lead rewrites
// them on the Training page. No prices, past work or promises: those change, and a wrong one said on a call binds us.

export interface Script { key: string; kind: 'script' | 'objection'; title: string; body: string }

export const SCRIPTS: Script[] = [
  { key: 'opening', kind: 'script', title: 'Opening the call', body: 'Hello, is that {name}? This is {you} from WyberAi. We build apps, websites and custom software for businesses. Do you have two minutes, or should I call at a better time?\n\nIf they say no, ask when. If they say stop, apologise, end the call and log "Do not call".\n\nOn a recorded call, say at the start that it is recorded.' },
  { key: 'discovery', kind: 'script', title: 'Finding the need', body: '1. What does your team still do by hand, on paper or in spreadsheets?\n2. Who does it, and how often?\n3. What goes wrong when it is missed or late?\n4. Have you tried to fix it? What happened?\n5. If it were fixed, what would change for you?\n6. Who else decides on something like this?\n\nAsk one at a time and write their words down, not yours.' },
  { key: 'next_step', kind: 'script', title: 'Agreeing the next step', body: 'Repeat their problem back in one sentence and check you have it right. Then: "The next step is a 30 minute call to go through how it would work. Would {day} or {other day} suit you?"\n\nDo not quote a price or a date for delivery. Say those come after the longer call.' },
  { key: 'voicemail', kind: 'script', title: 'Voicemail or missed call message', body: 'Hello {name}, {you} from WyberAi, about software for {company}. I will send a short note. You can reply to it with a time that suits you.' },
  { key: 'not_interested', kind: 'objection', title: 'We are not interested', body: 'Understood. Before I go: is that because it is handled already, or not a priority right now?\n\nIf it is a firm no, thank them and end. If they ask not to be called again, log "Do not call".' },
  { key: 'have_vendor', kind: 'objection', title: 'We already have someone who does this', body: 'That is good. Is there anything on the list they have not got to? Happy to be the second opinion on one piece of work.' },
  { key: 'no_budget', kind: 'objection', title: 'We have no budget', body: 'Fair. What is the manual work costing you now, in hours each week? If it is small, we should leave it. If it is large, it is worth a short call to see what a first small version would involve.' },
  { key: 'send_email', kind: 'objection', title: 'Just send me an email', body: 'Will do. So it is useful and not a brochure: what is the one thing you would want it to answer?' },
  { key: 'too_busy', kind: 'objection', title: 'I am busy', body: 'No problem. Is later today or tomorrow morning better?' },
  { key: 'off_shelf', kind: 'objection', title: 'We can buy ready-made software', body: 'Often that is the right answer. Where does the ready-made one not fit how you work? If nowhere, buy it.' },
  { key: 'ai_worry', kind: 'objection', title: 'Is it built by AI? Can we trust it?', body: 'We use AI tools to build faster, and you see working screens early so you can judge for yourself. What would you need to see to be comfortable?' },
  { key: 'how_much', kind: 'objection', title: 'How much does it cost?', body: 'It depends on what it has to do, and I would rather not guess and mislead you. Two or three questions now, and we can give you a proper figure after the longer call.' },
]

export const CRITERIA = [
  { key: 'opening', label: 'Opening and permission' }, { key: 'listening', label: 'Listened more than talked' }, { key: 'discovery', label: 'Found a real need' },
  { key: 'objections', label: 'Handled pushback calmly' }, { key: 'next_step', label: 'Agreed a clear next step' },
] as const

export type Scores = Record<string, number>

/** A mark from 1 to 5 for every criterion, or null. */
export function readScores(v: unknown): Scores | null {
  const s = (v ?? {}) as Record<string, unknown>
  const out: Scores = {}
  for (const c of CRITERIA) {
    const n = Number(s[c.key])
    if (!Number.isInteger(n) || n < 1 || n > 5) return null
    out[c.key] = n
  }
  return out
}
export const average = (s: Scores): number => Math.round((Object.values(s).reduce((a, b) => a + b, 0) / Object.values(s).length) * 10) / 10

export interface Targets { calls_per_day: number; connects_per_day: number; meetings_per_week: number }
export const NO_TARGETS: Targets = { calls_per_day: 0, connects_per_day: 0, meetings_per_week: 0 }
