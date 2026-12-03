// Category playbooks: what the best sites and apps in a category actually do, written down as data the builder reads, so a four-line brief about a
// dental clinic is designed to the level of the best dental sites instead of to a generic template.
//
// A playbook is PATTERNS, never a copy: which sections leading sites open with, which trust signals they show, how they handle booking, what
// their photography and type feel like. It never names a site to imitate and never carries their words or pictures.
//
// Where it comes from is recorded in `basis`. A researched playbook says when and from what; one written from general knowledge says so, and a
// category with no playbook gets one drafted by the model in the same shape (checked by the same validator), flagged as drafted.
//
// Used only when REFERENCE_PLAYBOOK=on (default off). Pure data and helpers apart from the one optional model call.

import { askForJson } from '../build-spec/ask'
import type { ModelCall, ModelReply } from '../build-spec/types'

export const referencePlaybookEnabled = (): boolean => process.env.REFERENCE_PLAYBOOK === 'on'

export interface CategoryPlaybook {
  id: string
  label: string
  /** Where this came from, in plain words. */
  basis: string
  /** What the strongest examples in this category get right, as short statements. */
  bestDo: string[]
  /** The order leading sites tell the story in, with what each part is for. */
  storyline: Array<{ part: string; for: string }>
  /** Proof that earns trust in this category, and how it is shown. */
  trust: string[]
  /** How the main action is offered, on every screen. */
  action: string
  /** How it should look and feel, in words an art director can act on. */
  look: { feel: string; imagery: string; type: string; motion: string }
  /** Small interactive pieces strong examples use. */
  interactions: string[]
  /** The voice of the words. */
  voice: string
  /** Things that mark a site as generic or untrustworthy in this category. */
  avoid: string[]
  /** Pieces the best examples have that our kit may not: the honest list that drives what to build next. */
  wishlist: string[]
}

const MATCHERS: Array<{ id: string; re: RegExp }> = [
  { id: 'dental', re: /\b(dental|dentist|dentistry|orthodont\w*|teeth|smile clinic|endodont\w*)\b/i },
  { id: 'restaurant', re: /\b(restaurant|cafe|café|bistro|diner|eatery|bakery|bar and grill|food truck|tiffin)\b/i },
  { id: 'fitness', re: /\b(gym|fitness|crossfit|yoga studio|pilates|personal trainer|boxing club)\b/i },
  { id: 'salon', re: /\b(salon|barber|spa\b|beauty parlou?r|nail studio|hair studio|makeup artist)\b/i },
]

const DENTAL: CategoryPlaybook = {
  id: 'dental', label: 'Dental clinic',
  basis: 'Researched 3 Dec 2026 from published roundups of current dental practice sites and patient-app guides. Patterns only; the sources are agency and vendor writing, so strong claims about results were left out.',
  bestDo: [
    'Open with a real person or a real smile, not stock photography of perfect teeth. It must feel like this clinic and this city.',
    'Make booking a few seconds of work: a booking button in the header, in the first screen and fixed to the bottom on a phone, plus click-to-call.',
    'Say what it costs to find out: new patient visit, insurance accepted, payment plans. Sites that make people phone to learn this lose them.',
    'Show the dentist as a person: face, training, a plain sentence about how they work with nervous patients.',
    'Treat fear as the real job: calm colour, soft corners, language that promises no surprises and no judgement.',
    'Let people do the paperwork ahead: new patient forms and a first visit walk-through so nothing is a surprise.',
  ],
  storyline: [
    { part: 'First screen', for: 'one plain promise about the visit, the main button (book), a second way in (call), and a real photo.' },
    { part: 'Reassurance strip', for: 'rating and review count only if the owner gave them, years in practice only if given, insurance and emergency availability.' },
    { part: 'Treatments by what the patient wants', for: 'named by need (fix a broken tooth, straighten, whiten, a check-up) with a short plain line each and a starting point, not a clinical list.' },
    { part: 'Meet the dentist', for: 'photo, name, a sentence on approach; this is what converts a nervous visitor.' },
    { part: 'Smile results', for: 'before and after, only with the patient’s consent, same lighting and angle; shown as sample until the owner adds real ones.' },
    { part: 'What your first visit is like', for: 'three or four steps from booking to leaving, with how long it takes.' },
    { part: 'Cost and insurance', for: 'what is accepted, payment options, how a price is given before treatment.' },
    { part: 'Questions', for: 'pain, cost, children, emergencies, anxiety.' },
    { part: 'Visit', for: 'address, hours, parking and transport, map, phone, and the booking form.' },
  ],
  trust: [
    'Reviews from real patients with first name and what they were treated for, never invented.',
    'Credentials and memberships the owner actually has, stated plainly.',
    'Clean photographs of the actual clinic and team.',
    'Emergency and same-day availability stated as a fact, with the number.',
    'No claim of "painless" or "best". Promise what the clinic does: explains first, stops when asked.',
  ],
  action: 'Book a visit, always visible, with a phone number beside it. On a phone the button stays at the bottom of the screen.',
  look: {
    feel: 'clean, calm and light; plenty of space; one fresh colour (teal, sky or a soft green) used sparingly with white and a warm neutral; soft corners.',
    imagery: 'natural light, real faces and a real clinic, shallow depth; no clip-art teeth, no glossy stock grins.',
    type: 'a friendly modern sans for text and a slightly warmer display face for headlines; generous size and line height for anxious readers.',
    motion: 'gentle reveals only; nothing that flashes or moves fast; the booking control never moves.',
  },
  interactions: [
    'a booking panel with treatment, preferred day and a phone number',
    'a first visit step-by-step',
    'a before and after slider, once real photos exist',
    'an insurance and payment answer that opens in place',
    'a treatments list that filters by what the patient wants fixed',
  ],
  voice: 'warm, plain and unhurried. Short sentences. Never clinical for its own sake and never salesy. Speaks to someone who is a little nervous.',
  avoid: [
    'stock photos of models with perfect teeth',
    'a wall of treatment names in medical language',
    'hiding prices, insurance or hours behind a phone call',
    'pop-ups, autoplay video, chat widgets that cover the booking button',
    'invented review counts, years or awards',
    'cream ground with orange accents, which reads as a cafe',
  ],
  wishlist: [
    'before and after slider',
    'sticky mobile booking bar',
    'first visit step component',
    'doctor profile card',
    'insurance and payment answer block',
    'treatment finder by need',
  ],
}

const RESTAURANT: CategoryPlaybook = {
  id: 'restaurant', label: 'Restaurant or cafe',
  basis: 'Written from general knowledge of strong restaurant sites. Not yet researched against current examples; treat as a starting point.',
  bestDo: ['Show the food and the room first, in natural light.', 'Put the menu in text a phone can read, never only a PDF.', 'Put hours, address and the way to book or order in the first screen.', 'Let one signature dish carry the story.'],
  storyline: [{ part: 'First screen', for: 'a strong food or room photo, the place and cuisine in one line, book or order button.' }, { part: 'The menu', for: 'real dishes with prices, grouped, easy to scan on a phone.' }, { part: 'The place', for: 'a short story and the people behind it.' }, { part: 'Visit', for: 'hours, address, map, phone, bookings.' }],
  trust: ['Real photos of the food', 'Hours that are correct', 'A named dish people come for'],
  action: 'Book a table or order, depending on what the owner offers; never promise delivery that is not set up.',
  look: { feel: 'warm and appetising, matched to the cuisine and price level', imagery: 'real dishes close up, hands, steam, the room at the time of day it is busiest', type: 'an expressive display face with a quiet text face', motion: 'slow, soft reveals' },
  interactions: ['a menu with category tabs', 'a hours-and-open-now line'],
  voice: 'specific, sensory and brief; names the ingredients.',
  avoid: ['a PDF-only menu', 'generic stock food photography', 'a long unbroken menu with no grouping'],
  wishlist: ['menu with category tabs', 'open-now indicator'],
}

const FITNESS: CategoryPlaybook = {
  id: 'fitness', label: 'Gym or fitness studio',
  basis: 'Written from general knowledge of strong fitness sites. Not yet researched against current examples; treat as a starting point.',
  bestDo: ['Show real members training, not models.', 'Make the trial or first class the one clear action.', 'Show the timetable and prices openly.', 'Let the coaches be people.'],
  storyline: [{ part: 'First screen', for: 'energy photo, one promise, free trial button.' }, { part: 'Classes and programmes', for: 'who each is for and the level.' }, { part: 'Timetable', for: 'this week at a glance.' }, { part: 'Coaches', for: 'faces and a line each.' }, { part: 'Plans and prices', for: 'plain tiers, no hidden joining fee.' }, { part: 'Visit', for: 'address, hours, map, phone.' }],
  trust: ['Real member photos with permission', 'Coach credentials the owner has', 'Clear cancellation terms'],
  action: 'Start with a free trial or first class.',
  look: { feel: 'confident and energetic, high contrast, strong type', imagery: 'real people mid-movement in the actual space', type: 'a bold grotesque display face with a clean text face', motion: 'quick, purposeful; not distracting from the timetable' },
  interactions: ['a weekly timetable with filters', 'a plan comparison'],
  voice: 'direct and encouraging; short imperative sentences; no shaming.',
  avoid: ['stock models', 'hidden prices', 'transformation claims the owner cannot back up'],
  wishlist: ['weekly timetable with filters', 'plan comparison'],
}

const SALON: CategoryPlaybook = {
  id: 'salon', label: 'Salon, barber or spa',
  basis: 'Written from general knowledge of strong salon sites. Not yet researched against current examples; treat as a starting point.',
  bestDo: ['Show the work: real results, cropped well.', 'Put the price list on the page with times.', 'Make booking one tap, with the stylist chosen if the owner offers it.', 'Show the space; people choose a place to relax.'],
  storyline: [{ part: 'First screen', for: 'a result or the space, the promise, book button.' }, { part: 'Services and prices', for: 'named plainly, with time and price.' }, { part: 'The work', for: 'a gallery of real results.' }, { part: 'The team', for: 'faces and specialities.' }, { part: 'Visit', for: 'address, hours, map, phone, booking.' }],
  trust: ['Real photographs of real work', 'Reviews from real clients', 'Hygiene practices stated plainly'],
  action: 'Book an appointment.',
  look: { feel: 'refined, calm, a little luxurious; matched to the price level', imagery: 'soft light, textures, close crops of real work', type: 'an elegant display face with a light text face', motion: 'slow and smooth' },
  interactions: ['a service list with price and time', 'a results gallery'],
  voice: 'calm, confident, personal.',
  avoid: ['stock photography', 'hidden prices', 'a cluttered gallery'],
  wishlist: ['service menu with price and time', 'results gallery'],
}

export const PLAYBOOKS: Record<string, CategoryPlaybook> = { dental: DENTAL, restaurant: RESTAURANT, fitness: FITNESS, salon: SALON }

/** The curated playbook for a brief, or null. The first matching category wins. */
export function playbookFor(text: string): CategoryPlaybook | null {
  for (const m of MATCHERS) if (m.re.test(text)) return PLAYBOOKS[m.id] ?? null
  return null
}

const list = (xs: string[]) => xs.map(x => `- ${x}`).join('\n')

/** For the art director: how this category should look and feel. */
export function lookGuidance(p: CategoryPlaybook): string {
  return [
    `Reference for a ${p.label.toLowerCase()} (what the strongest examples do; follow the feel, never copy a site):`,
    `Feel: ${p.look.feel}`, `Imagery: ${p.look.imagery}`, `Type: ${p.look.type}`, `Motion: ${p.look.motion}`,
    `Avoid:\n${list(p.avoid)}`,
  ].join('\n')
}

/** For the copy writer: the story to tell, the proof to show and the voice. Facts still come only from the owner. */
export function copyGuidance(p: CategoryPlaybook): string {
  return [
    `Category reference: ${p.label}. Write to the standard of the best examples in this category, without inventing anything the owner did not give.`,
    `What the best do:\n${list(p.bestDo)}`,
    `Story order:\n${p.storyline.map(s => `- ${s.part}: ${s.for}`).join('\n')}`,
    `Proof to show (only what is real):\n${list(p.trust)}`,
    `Main action: ${p.action}`,
    `Voice: ${p.voice}`,
    `Avoid:\n${list(p.avoid)}`,
  ].join('\n')
}

/** What a build could not show for lack of a component: the honest list. */
export function gapsFor(p: CategoryPlaybook, have: (name: string) => boolean): string[] {
  return p.wishlist.filter(w => !have(w))
}

// ── a playbook drafted by the model for a category we have not written one for ──────────────────────────

export function buildPlaybookPrompt(brief: string): { system: string; user: string } {
  return {
    system: [
      'You are a senior designer who has studied the best websites and apps in a business category. Write a short playbook of PATTERNS the strongest examples share, so a new site can be designed to that level.',
      'Patterns only. Never name a site to imitate, never quote their words, never invent statistics, awards or reviews.',
      'Be specific to the category: sections in the order leading sites use, how they earn trust, how the main action is offered, how they look and feel, and what makes a site in this category look generic.',
      'Reply with one JSON object: {"label": string, "bestDo": string[4..6], "storyline": [{"part": string, "for": string}] 5..9 items, "trust": string[3..5], "action": string, "look": {"feel": string, "imagery": string, "type": string, "motion": string}, "interactions": string[2..5], "voice": string, "avoid": string[3..6], "wishlist": string[2..6]}',
    ].join('\n'),
    user: `Business brief:\n${brief.slice(0, 1500)}`,
  }
}

const isStrings = (v: unknown, min: number, max: number): boolean => Array.isArray(v) && v.length >= min && v.length <= max && v.every(x => typeof x === 'string' && x.trim().length > 2 && x.length < 300)

export function validatePlaybook(v: unknown): string[] {
  const o = v as Partial<CategoryPlaybook> | null
  if (!o || typeof o !== 'object') return ['reply is not an object']
  const out: string[] = []
  if (typeof o.label !== 'string' || !o.label.trim()) out.push('label is required')
  if (!isStrings(o.bestDo, 3, 8)) out.push('bestDo must be 3 to 8 short statements')
  if (!Array.isArray(o.storyline) || o.storyline.length < 4 || o.storyline.length > 10 || o.storyline.some(s => typeof s?.part !== 'string' || typeof s?.for !== 'string')) out.push('storyline must be 4 to 10 parts, each with part and for')
  if (!isStrings(o.trust, 2, 6)) out.push('trust must be 2 to 6 statements')
  if (typeof o.action !== 'string' || o.action.length < 5) out.push('action is required')
  const l = o.look as CategoryPlaybook['look'] | undefined
  if (!l || ![l.feel, l.imagery, l.type, l.motion].every(x => typeof x === 'string' && x.length > 3)) out.push('look needs feel, imagery, type and motion')
  if (!isStrings(o.interactions, 1, 6)) out.push('interactions must be 1 to 6 statements')
  if (typeof o.voice !== 'string' || o.voice.length < 5) out.push('voice is required')
  if (!isStrings(o.avoid, 2, 8)) out.push('avoid must be 2 to 8 statements')
  if (!isStrings(o.wishlist, 1, 8)) out.push('wishlist must be 1 to 8 statements')
  // A playbook is patterns: it must not tell the builder to copy somebody or to make up proof.
  const text = JSON.stringify(o)
  if (/\b(copy|clone|imitate|replicate)\b[^.]{0,30}\b(site|website|page|design)\b/i.test(text)) out.push('must describe patterns, not tell the builder to copy a site')
  if (/https?:\/\/|www\./i.test(text)) out.push('must not contain web addresses')
  return out
}

export async function draftPlaybook(brief: string, call: ModelCall, onUsage: (r: ModelReply) => void): Promise<CategoryPlaybook | null> {
  const p = buildPlaybookPrompt(brief)
  const asked = await askForJson<Omit<CategoryPlaybook, 'id' | 'basis'>>({ call, system: p.system, user: p.user, attempts: 1, timeoutMs: 30000, onUsage, validate: validatePlaybook })
  if (!asked.ok) return null
  return { ...asked.value, id: 'drafted', basis: 'Drafted by the model for this brief from general knowledge of the category. Not researched against current examples.' }
}

/** The playbook for a brief: a written one if there is one, else a drafted one, else null. Never throws; a build is never blocked by it. */
export async function resolvePlaybook(brief: string, call: ModelCall, onUsage: (r: ModelReply) => void): Promise<CategoryPlaybook | null> {
  if (!referencePlaybookEnabled()) return null
  try { return playbookFor(brief) ?? await draftPlaybook(brief, call, onUsage) } catch { return null }
}

/** The look guidance for a brief, from a written playbook only (no model call), or an empty string. Used by web apps and SaaS, whose look is chosen the same way as a website's. */
export function lookGuidanceFor(brief: string): string {
  if (!referencePlaybookEnabled()) return ''
  const p = playbookFor(brief)
  return p ? `${'\n'}${'\n'}${lookGuidance(p)}` : ''
}
