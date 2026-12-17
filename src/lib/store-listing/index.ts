// The words a phone app needs on Google Play and the App Store, written for the project and held to each store's limits.
// The writer is told not to invent ratings, awards, prices or features the app does not have; anything it leaves out is left out.
// When no writer is available a plain listing is made from the app's name and what it was asked to be.

import type { ModelCall } from '@/lib/build-spec/types'
import { plural } from '@/lib/plural'

export const LIMITS = {
  apple: { name: 30, subtitle: 30, promo: 170, description: 4000, keywords: 100, whatsNew: 4000 },
  google: { title: 30, short: 80, full: 4000, whatsNew: 500 },
} as const

export interface Listing {
  apple: { name: string; subtitle: string; promo: string; description: string; keywords: string; whatsNew: string }
  google: { title: string; short: string; full: string; whatsNew: string }
}

const clean = (s: unknown, n: number): string => String(typeof s === 'string' ? s : '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n)

/** Cuts at a word end so a text that runs over still fits. */
export function fit(text: string, max: number): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')
}

/** The Apple keyword field: comma separated, no spaces after the commas, no word twice, within 100 characters. */
export function tidyKeywords(raw: string): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const w of raw.split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean)) {
    if (seen.has(w)) continue
    if ([...out, w].join(',').length > LIMITS.apple.keywords) break
    seen.add(w); out.push(w)
  }
  return out.join(',')
}

export function problems(l: Listing): { store: 'apple' | 'google'; field: string; text: string }[] {
  const out: { store: 'apple' | 'google'; field: string; text: string }[] = []
  for (const [k, max] of Object.entries(LIMITS.apple)) { const v = l.apple[k as keyof Listing['apple']]; if (v.length > max) out.push({ store: 'apple', field: k, text: `${plural(v.length - max, 'character')} too long for the App Store (${v.length} of ${max}).` }) }
  for (const [k, max] of Object.entries(LIMITS.google)) { const v = l.google[k as keyof Listing['google']]; if (v.length > max) out.push({ store: 'google', field: k, text: `${plural(v.length - max, 'character')} too long for Google Play (${v.length} of ${max}).` }) }
  if (!l.apple.description.trim()) out.push({ store: 'apple', field: 'description', text: 'The App Store needs a description.' })
  if (!l.google.short.trim()) out.push({ store: 'google', field: 'short', text: 'Google Play needs a short description.' })
  return out
}

export function plainListing(name: string, firstPrompt: string): Listing {
  const n = clean(name, 30) || 'My app'
  const about = clean(firstPrompt, 200)
  const body = `${n}${about ? `: ${about}` : ''}\n\nOpen the app, and everything you need is on the first screen.`
  return {
    apple: { name: n, subtitle: fit(about, 30), promo: fit(about || n, 170), description: fit(body, 4000), keywords: tidyKeywords(`${n},${about.split(/\W+/).filter(w => w.length > 3).slice(0, 8).join(',')}`), whatsNew: 'First release.' },
    google: { title: n, short: fit(about || `${n}, simply.`, 80), full: fit(body, 4000), whatsNew: 'First release.' },
  }
}

const parse = (reply: string): unknown => { const j = /\{[\s\S]*\}/.exec(reply)?.[0]; if (!j) return null; try { return JSON.parse(j) } catch { return null } }

export async function writeListing(context: string, name: string, firstPrompt: string, call: ModelCall | null): Promise<Listing> {
  const base = plainListing(name, firstPrompt)
  if (!call) return base
  try {
    const { text } = await call(
      `You write app store listings for a small business's phone app. Reply with only a JSON object: {"apple": {"name", "subtitle", "promo", "description", "keywords", "whatsNew"}, "google": {"title", "short", "full", "whatsNew"}}. Limits in characters: apple name ${LIMITS.apple.name}, subtitle ${LIMITS.apple.subtitle}, promo ${LIMITS.apple.promo}, description ${LIMITS.apple.description}, keywords ${LIMITS.apple.keywords} (comma separated, no spaces, single words people would search); google title ${LIMITS.google.title}, short ${LIMITS.google.short}, full ${LIMITS.google.full}, whatsNew ${LIMITS.google.whatsNew}. Plain words, concrete benefits, what the person can do in the app. Never invent ratings, awards, prices, user numbers or features that are not in the business facts. No emojis in names or keywords. whatsNew is "First release." unless told otherwise.`,
      `The app:\n${context.slice(0, 2500)}`,
    )
    const d = parse(text) as { apple?: Record<string, unknown>; google?: Record<string, unknown> } | null
    if (!d?.apple || !d?.google) return base
    const a = d.apple, g = d.google
    const pick = (v: unknown, n: number, fallback: string) => { const s = clean(v, n * 2); return s.length >= 2 ? fit(s, n) : fallback }
    return {
      apple: { name: pick(a.name, 30, base.apple.name), subtitle: pick(a.subtitle, 30, base.apple.subtitle), promo: pick(a.promo, 170, base.apple.promo), description: pick(a.description, 4000, base.apple.description), keywords: tidyKeywords(String(a.keywords ?? '')) || base.apple.keywords, whatsNew: pick(a.whatsNew, 4000, base.apple.whatsNew) },
      google: { title: pick(g.title, 30, base.google.title), short: pick(g.short, 80, base.google.short), full: pick(g.full, 4000, base.google.full), whatsNew: pick(g.whatsNew, 500, base.google.whatsNew) },
    }
  } catch { return base }
}
