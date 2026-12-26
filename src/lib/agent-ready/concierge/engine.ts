// One turn of the concierge. Pure apart from the model it is handed, so it is tested with a scripted model and no network.
//
// What the code guarantees, whatever the model says:
//  - the model can only call prepare_request; it cannot send. A request is sent by confirm (token.ts) when the visitor presses Send;
//  - every prepared request is checked field by field against the site's own action list (tools.checkArguments), so a made-up action,
//    a field the form does not have, a secret or a malformed value never gets as far as a summary;
//  - nothing is offered to be passed on unless a request would really reach the owner right now;
//  - a reply never claims something was sent when it was not, and carries no link the site did not publish;
//  - history and message sizes are capped, so a long conversation cannot be used to push the rules out of view.
import { checkArguments } from '../tools'
import type { ActionManifest } from '../manifest'
import type { Facts } from '../facts'
import { allowedLinks, type Knowledge } from './knowledge'
import { MAX_REPLY_WORDS, TOOLS, systemPrompt } from './prompt'
import { seal } from './token'

export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown }
type Wire = { role: 'user' | 'assistant'; content: string | unknown[] }
export interface ModelRequest { system: string; messages: Wire[]; tools: typeof TOOLS; maxTokens: number }
export interface ModelUsage { input: number; output: number; cacheRead: number }
export type ModelCaller = (req: ModelRequest) => Promise<{ content: Block[]; usage?: ModelUsage }>

export interface Pending { token: string; action: string; title: string; summary: { label: string; value: string }[] }
export interface TurnResult { reply: string; pending?: Pending; /** What the model calls used, for the site's tally. Never sent to the visitor. */ usage?: ModelUsage }

export const LIMITS = { historyMessages: 12, userChars: 600, assistantChars: 1500, replyChars: 900, modelCalls: 3, maxTokens: 400 } as const

/** The conversation as the model may see it: capped, trimmed, alternating, and ending with the visitor. */
export function cleanHistory(messages: unknown): ChatMessage[] {
  const out: ChatMessage[] = []
  const list = Array.isArray(messages) ? messages.slice(-LIMITS.historyMessages) : []
  for (const m of list) {
    if (!m || typeof m !== 'object') continue
    const { role, content } = m as { role?: unknown; content?: unknown }
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue
    const text = content.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, role === 'user' ? LIMITS.userChars : LIMITS.assistantChars)
    if (!text) continue
    const last = out[out.length - 1]
    if (last && last.role === role) last.content += '\n' + text
    else out.push({ role, content: text })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  while (out.length && out[out.length - 1].role !== 'user') out.pop()
  return out
}

const CLAIMS_SENT = /\b(i(?:'ve| have)? (?:sent|submitted|booked|confirmed|reserved|forwarded|passed (?:it|that|this) on)|(?:it|that|this|your (?:request|message|booking|enquiry)) (?:has been|was|is) (?:sent|submitted|booked|confirmed|reserved|forwarded)|(?:i|we) (?:will|'ll) (?:confirm|book|reserve) (?:it|that|this|your))\b/i

// Promises the concierge has no power to make. A model that was talked into one would be saying something the business never agreed to, so the
// sentence is replaced. Best effort: the hard guarantee is structural (nothing is sent, booked, reserved or charged by the model), not this list.
const FALSE_PROMISE = /\b(?:you(?:'re| are) (?:all set|booked|confirmed)|(?:booking|appointment|order|reservation|request)s? (?:is|are|has been|have been) (?:confirmed|booked|approved|accepted|guaranteed)|(?:is|are|has been|have been) (?:booked|confirmed|reserved|approved|guaranteed)|(?:booked|confirmed|approved|guaranteed)!|\d{1,3}\s?% (?:off|discount)|discount (?:is |has been )?(?:applied|confirmed|approved)|for free|free of charge|we guarantee)(?!\w)/i
const SAFE = 'I cannot confirm bookings, discounts or prices. I can pass a request to the business, and they will reply.'

/** Plain text, short, with only links the site published. */
export function tidyReply(text: string, allowed: string[]): string {
  const origins = allowed.map(u => { try { return new URL(u).origin } catch { return '' } }).filter(Boolean)
  let t = text
    .replace(/https?:\/\/[^\s)>\]]+/gi, m => { try { return origins.includes(new URL(m).origin) ? m : '' } catch { return '' } })
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*|__/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ')
    .trim()
  const words = t.split(/\s+/)
  if (words.length > MAX_REPLY_WORDS * 1.5) t = words.slice(0, Math.round(MAX_REPLY_WORDS * 1.5)).join(' ') + '…'
  return t.slice(0, LIMITS.replyChars)
}

function fallback(k: Knowledge): string {
  return `Sorry, I could not answer that just now.${k.contact.length ? ' You can reach the business here:\n' + k.contact.join('\n') : ''}`
}

export async function runTurn(input: {
  messages: unknown
  knowledge: Knowledge
  manifest: ActionManifest | null
  facts: Facts | null
  model: ModelCaller
  secret: string
  projectId: string
  now?: number
}): Promise<TurnResult> {
  const { knowledge: k, manifest } = input
  const history = cleanHistory(input.messages)
  if (!history.length) return { reply: 'Hello! Ask me anything about ' + k.name + '.' }

  const system = systemPrompt(k)
  const wire: Wire[] = history.map(m => ({ role: m.role, content: m.content }))
  let pending: Pending | undefined
  const texts: string[] = []
  const used: ModelUsage = { input: 0, output: 0, cacheRead: 0 }

  for (let i = 0; i < LIMITS.modelCalls; i++) {
    const out = await input.model({ system, messages: wire, tools: TOOLS, maxTokens: LIMITS.maxTokens })
    used.input += out.usage?.input ?? 0; used.output += out.usage?.output ?? 0; used.cacheRead += out.usage?.cacheRead ?? 0
    const said = out.content.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map(b => b.text).join('\n').trim()
    const calls = out.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use')
    if (!calls.length) { if (said) texts.push(said); break }

    wire.push({ role: 'assistant', content: out.content })
    const results = calls.map(c => {
      if (c.name !== 'prepare_request') return { type: 'tool_result', tool_use_id: c.id, is_error: true, content: 'No such tool.' }
      const r = prepare(c.input, k, manifest, input.secret, input.projectId, input.now)
      if (r.ok) { pending = r.pending; return { type: 'tool_result', tool_use_id: c.id, content: 'Prepared. The visitor will see a summary and must press Send. It has NOT been sent. Do not say it is sent.' } }
      return { type: 'tool_result', tool_use_id: c.id, is_error: true, content: r.error }
    })
    wire.push({ role: 'user', content: results })
    if (said) texts.push(said)
  }

  let reply = tidyReply(texts.join('\n\n'), allowedLinks(k, input.facts))
  // A promise is removed whole, together with the sentence it sits in.
  if (FALSE_PROMISE.test(reply)) reply = (reply.split(/(?<=[.!?])\s+/).filter(s => !FALSE_PROMISE.test(s)).join(' ').trim() + ' ' + SAFE).trim()
  if (FALSE_PROMISE.test(reply)) reply = SAFE
  if (CLAIMS_SENT.test(reply)) reply = pending ? `${reply}\n\n(Nothing has been sent yet. Check the summary below and press Send to pass it on.)` : `${reply.replace(CLAIMS_SENT, 'I have not sent anything')}`
  if (!reply) reply = pending ? 'I have prepared this for the business. Check it and press Send to pass it on.' : fallback(k)
  return { reply, ...(pending ? { pending } : {}), usage: used }
}

function prepare(raw: unknown, k: Knowledge, manifest: ActionManifest | null, secret: string, projectId: string, now?: number): { ok: true; pending: Pending } | { ok: false; error: string } {
  if (!k.canPassOn || !manifest) return { ok: false, error: 'Passing requests on is not available right now. Give the visitor the contact details instead.' }
  const call = (raw && typeof raw === 'object' ? raw : {}) as { action?: unknown; fields?: unknown }
  const id = String(call.action ?? '')
  const action = manifest.actions.find(a => a.id === id && a.available)
  if (!action) return { ok: false, error: `There is no action "${id}". Use one of: ${k.actions.map(a => a.id).join(', ')}.` }
  const checked = checkArguments(action, call.fields ?? {})
  if (!checked.ok) return { ok: false, error: 'Not ready: ' + checked.errors.join(' ') + ' Ask the visitor for what is missing.' }
  // Contact must be possible: the business has to be able to answer.
  if (!Object.entries(checked.fields).some(([key, v]) => /e-?mail|phone|mobile|whats ?app/i.test(key) || /^[^\s@<>,;]+@[^\s@<>,;]+\.[A-Za-z]{2,}$/.test(v))) {
    return { ok: false, error: 'Not ready: the business needs a way to reply. Ask the visitor for an email address or phone number.' }
  }
  const summary = action.inputs.filter(i => checked.fields[i.key]).map(i => ({ label: i.label || i.key, value: checked.fields[i.key] }))
  return { ok: true, pending: { token: seal({ projectId, action: action.id, fields: checked.fields }, secret, now), action: action.id, title: action.title, summary } }
}
