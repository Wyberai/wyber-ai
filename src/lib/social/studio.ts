// Social Studio: what the business is, what to post next, and the board of posts waiting for the owner's yes.
// Nothing is posted from here: the owner approves, opens the network and presses its Post button.

import { NETWORKS, fitTo, networkById, type NetworkId } from './networks'
import { upcoming, type Country } from './festivals'

export const socialStudioOffered = () => process.env.NEXT_PUBLIC_SOCIAL_STUDIO === 'on'

export interface Profile { sells: string; different: string; buyers: string; city: string; country: Country; language: string; tone: string }
export type CardStatus = 'suggested' | 'approved' | 'posted'
export interface Job { handle: string; credits: number; at: string }
/** `media` and `job` are written by the server only: a job remembers what was charged. */
export interface Card { id: string; status: CardStatus; network: NetworkId; text: string; title?: string; reason?: string; at: string; media?: string; job?: Job; making?: boolean }
export interface Studio { profile: Profile | null; cards: Card[] }

export const LANGUAGES = ['English', 'Hindi', 'Hinglish', 'Kannada', 'Tamil', 'Telugu', 'Marathi', 'Gujarati', 'Malayalam', 'Bengali', 'Punjabi', 'Arabic']
export const MAX_CARDS = 60

// A model with nothing to say sometimes writes a filler word instead of leaving the box empty.
const FILLER = /^[<[(]?\s*(unknown|n\/a|none|not (said|given|specified|mentioned))\s*[>\])]?\.?$/i
const line = (v: unknown, n: number) => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : ''
  return FILLER.test(s) ? '' : s
}

export function cleanProfile(v: unknown): Profile {
  const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const country = p.country === 'IN' || p.country === 'AE' ? p.country : 'other'
  const language = LANGUAGES.includes(p.language as string) ? (p.language as string) : 'English'
  return { sells: line(p.sells, 300), different: line(p.different, 300), buyers: line(p.buyers, 200), city: line(p.city, 80), country, language, tone: line(p.tone, 120) }
}

export function cleanCards(v: unknown): Card[] {
  if (!Array.isArray(v)) return []
  const out: Card[] = []
  const seen = new Set<string>()
  for (const raw of v) {
    const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const network = networkById(String(c.network))?.id
    const id = line(c.id, 60)
    const text = typeof c.text === 'string' ? c.text.slice(0, 10_000) : ''
    if (!network || !id || seen.has(id) || !text.trim()) continue
    seen.add(id)
    const media = typeof c.media === 'string' && /^https:\/\/[^\s"'<>]{1,500}$/.test(c.media) ? c.media : ''
    const j = c.job as Partial<Job> | undefined
    const job = j && typeof j.handle === 'string' && typeof j.credits === 'number' ? { handle: j.handle.slice(0, 1000), credits: j.credits, at: line(j.at, 30) } : null
    const status: CardStatus = c.status === 'approved' || c.status === 'posted' ? c.status : 'suggested'
    out.push({ id, status, network, text, at: line(c.at, 30), ...(line(c.title, 300) ? { title: line(c.title, 300) } : {}), ...(line(c.reason, 200) ? { reason: line(c.reason, 200) } : {}), ...(media ? { media } : {}), ...(job ? { job } : {}) })
  }
  // Oldest posted ones are dropped first, so what is waiting is never lost to make room.
  while (out.length > MAX_CARDS) {
    const i = out.findIndex(c => c.status === 'posted' && !c.job)
    out.splice(i >= 0 ? i : Math.max(0, out.findIndex(c => !c.job)), 1)
  }
  return out
}

const RULES = 'Write the way a real owner would speak: plain words, concrete things, no buzzwords, at most two emojis. Never invent a price, discount, offer, award, phone number, address, number of customers or customer quote. If a detail is not in the business facts, leave it out.'

export const PROFILE_TOOL = {
  name: 'business_profile',
  description: 'What this business is, from its own app.',
  input_schema: {
    type: 'object' as const,
    properties: {
      sells: { type: 'string', description: 'What it sells or does, one sentence.' },
      different: { type: 'string', description: 'What makes it different, only if the facts say so. Otherwise empty.' },
      buyers: { type: 'string', description: 'Who buys, a few words.' },
      city: { type: 'string', description: 'City or area, only if the facts name it.' },
      country: { type: 'string', enum: ['IN', 'AE', 'other'] },
      tone: { type: 'string', description: 'How it should sound, a few words.' },
    },
    required: ['sells', 'different', 'buyers', 'city', 'country', 'tone'],
  },
}
export const PROFILE_SYSTEM = 'You read what a small business asked its app to do and fill in its profile. Use only what the facts say; leave a field empty rather than guess.'

export const SUGGEST_TOOL = {
  name: 'suggest_posts',
  description: 'Three posts the owner could publish next.',
  input_schema: {
    type: 'object' as const,
    properties: {
      posts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            network: { type: 'string', enum: NETWORKS.map(n => n.id) },
            text: { type: 'string' },
            title: { type: 'string', description: 'For reddit only.' },
            reason: { type: 'string', description: 'In English, one short line: why this post now.' },
          },
          required: ['network', 'text', 'reason'],
        },
      },
    },
    required: ['posts'],
  },
}

export function suggestSystem(language: string): string {
  return `You plan the next three social posts for a small business. The three must be clearly different from each other: for example one tied to a coming date (only one of the dates listed, and only if it suits the business), one about the product or how the work is done, and one that asks or invites customers. Do not repeat what was posted recently. Write the post text in ${language}. ${RULES}`
}

export function suggestMessage(p: Profile, today: string, recent: string[], about: string): string {
  const dates = upcoming(p.country, today, 30).map(f => `- ${f.name}: ${f.date}, in ${f.inDays} days${f.about ? ' (date may move by a day)' : ''}`).join('\n')
  const styles = NETWORKS.map(n => `- ${n.id}, at most ${n.maxChars} characters: ${n.tone}`).join('\n')
  return [
    `Today: ${today}`,
    `Sells: ${p.sells || '(not said)'}`, `Different because: ${p.different || '(not said)'}`, `Buyers: ${p.buyers || '(not said)'}`, `City: ${p.city || '(not said)'}`, `Tone: ${p.tone || 'friendly and plain'}`,
    about ? `The owner wants these to be about: ${about}` : '',
    `Dates coming up:\n${dates || '(none in the next month)'}`,
    `Posted or waiting already:\n${recent.map(r => `- ${r.slice(0, 120)}`).join('\n') || '(nothing)'}`,
    `Networks and their style:\n${styles}`,
  ].filter(Boolean).join('\n')
}

/** The model's three posts as cards, cut to each network's limit. */
export function toCards(input: unknown, now: Date): Card[] {
  const posts = (input as { posts?: unknown })?.posts
  if (!Array.isArray(posts)) return []
  return cleanCards(posts.slice(0, 3).map((p, i) => {
    const r = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const network = networkById(String(r.network))?.id
    return { id: `${now.getTime().toString(36)}-${i}`, status: 'suggested', network, text: network && typeof r.text === 'string' ? fitTo(network, r.text) : '', title: r.title, reason: r.reason, at: now.toISOString() }
  }))
}

/** What the browser may change: words, network and status. Pictures, videos and jobs stay as the server has them. */
export function mergeCards(stored: Card[], sent: unknown): Card[] {
  const have = new Map(stored.map(c => [c.id, c]))
  const next = cleanCards(sent).map(({ media: _m, job: _j, ...c }) => {
    const s = have.get(c.id)
    return { ...c, ...(s?.media ? { media: s.media } : {}), ...(s?.job ? { job: s.job } : {}) }
  })
  // A video still being made was paid for, so its card cannot be removed until it arrives.
  const kept = new Set(next.map(c => c.id))
  return cleanCards([...next, ...stored.filter(c => c.job && !kept.has(c.id))])
}

/** What is sent to the browser: a job becomes "being made". */
export const forBrowser = (cards: Card[]): Card[] => cards.map(({ job, ...c }) => (job ? { ...c, making: true } : c))
