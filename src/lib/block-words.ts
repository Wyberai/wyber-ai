// Before a component goes on someone's page, its sample words are rewritten for their business. The model only supplies new text for the
// existing text slots (it cannot change code), and nothing that reads as a fact about the business is accepted: no prices, reviews, counts
// or names the owner did not give. If the rewrite fails, the component is not added and nothing is charged: sample words about another
// business must never reach a live page.

import type { ModelCall } from './build-spec/types'
import { placeRule } from './reference/local'

export type Slot = { start: number; end: number; quote: "'" | '"' | 'text'; value: string }

/** Settings, not words a visitor reads. */
const SETTING = /(?:\b(?:className|class|href|variant|id|value|status|key|type|align|color|side|as|by|ratio|period|size|tone|until|alt|image|video|src|filename|language|orbColor|orbPosition|ribbonSide|notchCorner|position|mode|direction|speed|aspect|storageKey|iosHref|androidHref|ctaHref|secondaryHref|columns|highlightIndex|dotColor)\s*[:=]\s*\{?\s*)$/

/** Text a visitor would read in a piece of component code: quoted strings, and words sitting between tags. */
export function wordSlots(usage: string): Slot[] {
  const slots: Slot[] = []
  for (const m of usage.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|>([^<>{}]+)</g)) {
    const text = m[1] ?? m[2] ?? m[3] ?? ''
    if (!/\p{L}{2,}/u.test(text) || text.startsWith('#') || text === 'HERO_PHOTO') continue
    const start = (m.index ?? 0) + 1
    if (m[3] === undefined && SETTING.test(usage.slice(0, m.index))) continue
    slots.push({ start, end: start + text.length, quote: m[3] !== undefined ? 'text' : m[1] !== undefined ? "'" : '"', value: text.replace(/\\(.)/g, '$1') })
  }
  return slots
}

const MONEY = /(?:₹|\$|€|£|\bRs\.?)\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:rupees|dollars|\/-)/i
/** Pieces whose words are other people's: a customer's praise can only come from a customer. */
const REVIEWS = new Set(['ReviewRiver', 'FlipReviews', 'TestimonialCard', 'TestimonialWall', 'ParallaxQuote'])
const NUMBERS = new Set(['CountStats', 'StatBlock', 'StatsBanner', 'StatCounterGrid', 'SavingsCalculator', 'ProgressRing', 'MiniBarChart', 'Sparkline'])

export const needsOwnerFacts = (id: string): string | null =>
  REVIEWS.has(id) ? 'Put in real words from your customers.'
    : id === 'VersusTable' || id === 'ComparisonTable' ? 'Every tick is a claim about your business: keep only the true ones.'
    : NUMBERS.has(id) ? 'The numbers are blank or examples: put in your own.'
    : /Pric|Plan|PriceList/.test(id) ? 'Add your prices; none were made up.'
    : null

export function fillPrompt(componentLabel: string, business: string, slots: Slot[]): { system: string; user: string } {
  return {
    system: [
      'You rewrite the sample text of a website component so that it is about one particular business. Return ONE JSON object and nothing else.',
      'It has exactly the same numbered keys as the sample, each with your new string for that number, even where two samples are alike. Keep each about as long as the original, and keep its role (a heading stays a heading, a button stays a button).',
      'Use only facts given about the business. Never invent prices, numbers, years, awards, people\'s names, reviews or quotes. Where a fact is needed and not given, write a short plain placeholder such as "Add your price" or "A customer\'s words go here".',
      'No exclamation marks, no superlatives. No web addresses.',
      placeRule(business),
    ].join('\n'),
    user: [`Component: ${componentLabel}`, `The business:\n${business.slice(0, 3000)}`, `Sample strings (${slots.length}):\n${JSON.stringify(Object.fromEntries(slots.map((s, i) => [i + 1, s.value])))}`].join('\n\n'),
  }
}

/** Anything that would break the code, or read as a made-up fact, is taken out of a replacement. */
export function safeWords(id: string, original: string, next: string, business: string): string {
  let out = next.replace(/[<>{}\r\n]/g, ' ').replace(/https?:\/\/\S+/gi, '').replace(/\s{2,}/g, ' ').trim().slice(0, Math.max(60, original.length * 3))
  if (!out) return original
  const money = MONEY.exec(out)
  if (money && !business.replace(/\s/g, '').includes(money[0].replace(/\s/g, ''))) out = 'Ask us'
  if (REVIEWS.has(id) && original.length > 24) out = 'A customer’s words go here'
  return out
}

export function applyWords(usage: string, slots: Slot[], words: string[]): string {
  let out = usage
  for (let i = slots.length - 1; i >= 0; i--) {
    const s = slots[i]
    const word = words[i]
    const written = s.quote === 'text' ? word : s.quote === '"' ? word.replace(/["\\]/g, '’') : word.replace(/\\/g, '').replace(/'/g, '’')
    out = out.slice(0, s.start) + written + out.slice(s.end)
  }
  return out
}

/** Example amounts and counts in the sample are not this business's: counts become 0, so a blank is obvious. */
export function blankNumbers(id: string, usage: string): string {
  let out = usage.replace(/(\b(?:price|monthly|yearly)\s*[:=]\s*)(['"])[^'"]*\2/g, '$1$2Ask us$2')
  // "per visit" or "/month" belongs to the sample's price, not to "Ask us".
  out = out.replace(/\bperiod="[^"]*"/g, 'period=""')
  // Beside "Ask us", a software button such as "Get started" or "Start free" makes no sense for a shop.
  if (/pric/i.test(id)) out = out.replace(/(\b\w*[cC]ta\w*\s*[:=]\s*)(['"])(?:Get started|Start [^'"]*|Subscribe|Choose [^'"]*)\2/g, '$1$2Ask us$2')
  if (NUMBERS.has(id)) out = out.replace(/(\bvalue\s*[:=]\s*\{?)\d[\d.]*/g, '$10')
  return out
}

export type Filled = { ok: true; usage: string } | { ok: false; reason: string }

export async function fillUsage(id: string, label: string, usage: string, business: string, call: ModelCall): Promise<Filled> {
  const base = blankNumbers(id, usage)
  // A price already blanked stays as it is; there is nothing to rewrite in it.
  const slots = wordSlots(base).filter(s => s.value !== 'Ask us')
  if (!slots.length) return { ok: true, usage: base }
  const failed: Filled = { ok: false, reason: 'The words for your business could not be written just now, so nothing was added or charged. Try again.' }
  const p = fillPrompt(label, business, slots)
  // A second try costs a fraction of a cent and saves the person pressing the button again.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const words = readWords((await call(p.system, p.user)).text, slots.length)
      if (words) return { ok: true, usage: applyWords(base, slots, slots.map((s, i) => safeWords(id, s.value, words[i], business))) }
    } catch (e) {
      console.error('[block-words]', id, e instanceof Error ? e.message : e)
    }
  }
  console.error('[block-words] no usable reply for', id)
  return failed
}

/** One string for every slot, from a numbered object (or a list of the right length), whatever is written around it. */
export function readWords(reply: string, count: number): string[] | null {
  const json = /[[{][\s\S]*[\]}]/.exec(reply)?.[0]
  if (!json) return null
  try {
    const value = JSON.parse(json) as Record<string, unknown> | unknown[]
    const words = Array.isArray(value) ? (value.length === count ? value : null) : Array.from({ length: count }, (_, i) => value[String(i + 1)])
    return words && words.every(w => typeof w === 'string') ? (words as string[]) : null
  } catch { return null }
}

/** What is known about the business: its name, what the person asked for, and the words already on its pages. */
export function businessContext(name: string, firstPrompt: string, files: Record<string, { content?: string } | string>): string {
  const page = ['src/Site.tsx', 'src/App.tsx', 'App.tsx', 'schema.ts'].map(p => files[p]).map(v => (typeof v === 'string' ? v : v?.content ?? '')).join('\n')
  const words = [...page.matchAll(/"(?:brand|headline|sub|title|text|label|appName)"?\s*:\s*"((?:[^"\\]|\\.){3,160})"/g)].map(m => m[1]).slice(0, 40)
  return [`Name: ${name}`, firstPrompt ? `Asked for: ${firstPrompt.slice(0, 800)}` : '', words.length ? `Words already on the page: ${words.join(' | ')}` : ''].filter(Boolean).join('\n')
}
