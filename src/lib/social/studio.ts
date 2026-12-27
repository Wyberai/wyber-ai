// Social Studio: what the business is, what to post next, and the board of posts waiting for the owner's yes.
// Nothing is posted from here: the owner approves, opens the network and presses its Post button.

import { NETWORKS, fitTo, networkById, type NetworkId } from './networks'
import { upcoming, type Country } from './festivals'

export const socialStudioOffered = () => process.env.NEXT_PUBLIC_SOCIAL_STUDIO === 'on'

/** `always` is the owner's standing orders: followed in every post, picture and video. */
export interface Profile { sells: string; different: string; buyers: string; city: string; country: Country; language: string; tone: string; always: string }
export type CardStatus = 'suggested' | 'approved' | 'posted'
/** `via` is whose account is making it: ours, or the owner's own saved key. */
export interface Job { handle: string; credits: number; at: string; via?: string }
/** `media`, `photo` and `job` are written by the server only: a job remembers what was charged. `photo` is the owner's own picture to start from, `due` the day they mean to post. */
export interface Card { id: string; status: CardStatus; network: NetworkId; text: string; title?: string; reason?: string; at: string; due?: string; media?: string; photo?: string; job?: Job; making?: boolean; clicks?: number }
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
  return { sells: line(p.sells, 300), different: line(p.different, 300), buyers: line(p.buyers, 200), city: line(p.city, 80), country, language, tone: line(p.tone, 120), always: line(p.always, 600) }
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
    const job = j && typeof j.handle === 'string' && typeof j.credits === 'number' ? { handle: j.handle.slice(0, 2000), credits: j.credits, at: line(j.at, 30), ...(line(j.via, 60) ? { via: line(j.via, 60) } : {}) } : null
    const photo = typeof c.photo === 'string' && /^https:\/\/[^\s"'<>]{1,500}$/.test(c.photo) ? c.photo : ''
    const due = typeof c.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.due) ? c.due : ''
    const status: CardStatus = c.status === 'approved' || c.status === 'posted' ? c.status : 'suggested'
    out.push({ id, status, network, text, at: line(c.at, 30), ...(line(c.title, 300) ? { title: line(c.title, 300) } : {}), ...(line(c.reason, 200) ? { reason: line(c.reason, 200) } : {}), ...(due ? { due } : {}), ...(media ? { media } : {}), ...(photo ? { photo } : {}), ...(job ? { job } : {}) })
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

/** The owner's standing orders outrank our own house style and each network's usual style. */
const orders = (always: string) => (always ? ` The owner's standing orders override everything above, including each network's usual style and the emoji allowance: ${always}` : '')

export function suggestSystem(language: string, always = ''): string {
  return `You plan the next social posts for a small business: three, unless the owner asks this time for one or two, then exactly that many. They must be clearly different from each other: for example one tied to a coming date (only one of the dates listed, and only if it suits the business), one about the product or how the work is done, and one that asks or invites customers. Do not repeat what was posted recently. Write the post text in ${language}. ${RULES}${orders(always)}`
}

export function suggestMessage(p: Profile, today: string, recent: string[], about: string): string {
  const dates = upcoming(p.country, today, 30).map(f => `- ${f.name}: ${f.date}, in ${f.inDays} days${f.about ? ' (date may move by a day)' : ''}`).join('\n')
  const styles = NETWORKS.map(n => `- ${n.id}, at most ${n.maxChars} characters: ${n.tone}`).join('\n')
  return [
    `Today: ${today}`,
    `Sells: ${p.sells || '(not said)'}`, `Different because: ${p.different || '(not said)'}`, `Buyers: ${p.buyers || '(not said)'}`, `City: ${p.city || '(not said)'}`, `Tone: ${p.tone || 'friendly and plain'}`,
    p.always ? `The owner's standing orders, to follow in every post: ${p.always}` : '',
    about ? `The owner asks this time, which comes first over the rest: ${about}` : '',
    `Dates coming up:\n${dates || '(none in the next month)'}`,
    `Posted or waiting already:\n${recent.map(r => `- ${r.slice(0, 120)}`).join('\n') || '(nothing)'}`,
    `Networks and their style:\n${styles}`,
  ].filter(Boolean).join('\n')
}

const NO_EMOJI = /\b(no|never|without|don'?t|do not|avoid)\b[^.;\n]{0,30}\bemojis?\b/i
export function obey(text: string, always: string): string {
  if (!NO_EMOJI.test(always)) return text
  return text.replace(/[ \t]*(?![0-9#*©®™])\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F\u200D\p{Extended_Pictographic}]*/gu, '').replace(/^[ \t]+/gm, '').trim()
}

/** The model's posts as cards, cut to each network's limit. */
export function toCards(input: unknown, now: Date, always = ''): Card[] {
  const posts = (input as { posts?: unknown })?.posts
  if (!Array.isArray(posts)) return []
  return cleanCards(posts.slice(0, 3).map((p, i) => {
    const r = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const network = networkById(String(r.network))?.id
    return { id: `${now.getTime().toString(36)}-${i}`, status: 'suggested', network, text: network && typeof r.text === 'string' ? fitTo(network, obey(r.text, always)) : '', title: r.title, reason: r.reason, at: now.toISOString() }
  }))
}

/** What the browser may change: words, network and status. Pictures, videos and jobs stay as the server has them. */
export function mergeCards(stored: Card[], sent: unknown): Card[] {
  const have = new Map(stored.map(c => [c.id, c]))
  const next = cleanCards(sent).map(({ media: _m, photo: _p, job: _j, ...c }) => {
    const s = have.get(c.id)
    return { ...c, ...(s?.media ? { media: s.media } : {}), ...(s?.photo ? { photo: s.photo } : {}), ...(s?.job ? { job: s.job } : {}) }
  })
  // A video still being made was paid for, so its card cannot be removed until it arrives.
  const kept = new Set(next.map(c => c.id))
  return cleanCards([...next, ...stored.filter(c => c.job && !kept.has(c.id))])
}

/** What is sent to the browser: a job becomes "being made". */
export const forBrowser = (cards: Card[]): Card[] => cards.map(({ job, ...c }) => (job ? { ...c, making: true } : c))

/** Words a visitor would read in the app's own pages, for a first draft of the profile when nothing else says what it sells. */
export function pageWords(files: Record<string, { content?: string } | string>): string {
  const seen = new Set<string>()
  for (const [path, file] of Object.entries(files)) {
    if (!/\.(tsx|jsx|ts|html)$/.test(path) || /\.test\.|components\/ui\//.test(path)) continue
    const code = typeof file === 'string' ? file : file?.content ?? ''
    for (const m of code.matchAll(/>\s*([^<>{}=;]{20,240}?)\s*<|"([^"\n<>{}=;\/:]{20,240})"|'([^'\n<>{}=;\/:]{20,240})'/g)) {
      const words = (m[1] ?? m[2] ?? m[3]).replace(/\s+/g, ' ').trim()
      // Sentences, not lists of style names.
      if (words.split(' ').length >= 4 && !/\b[a-z]+-[a-z0-9\[]+\b.*\b[a-z]+-[a-z0-9\[]+\b/.test(words)) seen.add(words)
    }
  }
  return [...seen].join(' | ').slice(0, 2500)
}

export const REWRITE_TOOL = {
  name: 'rewritten_post',
  description: 'The post, changed as the owner asked.',
  input_schema: { type: 'object' as const, properties: { text: { type: 'string' }, title: { type: 'string', description: 'For reddit only.' } }, required: ['text'] },
}
export const rewriteSystem = (language: string, always = '') => `You change one social post the way its owner asks. Keep what they did not ask to change. Write in ${language} unless they ask for another language. ${RULES}${orders(always)}`
export function rewriteMessage(p: Profile | null, c: Card, instruction: string): string {
  const n = networkById(c.network)!
  return [`Network: ${n.label}, at most ${n.maxChars} characters: ${n.tone}`, p?.sells ? `Sells: ${p.sells}` : '', p?.always ? `Standing orders: ${p.always}` : '', `The post now:\n${c.text.slice(0, 4000)}`, `What the owner asks: ${instruction}`].filter(Boolean).join('\n')
}
