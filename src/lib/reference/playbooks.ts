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
  { id: 'bakery', re: /\b(bakery|bakers?|cake shop|patisserie)\b/i },
  { id: 'restaurant', re: /\b(restaurant|cafe|café|bistro|diner|eatery|bar and grill|food truck|tiffin)\b/i },
  { id: 'fitness', re: /\b(gym|fitness|crossfit|yoga studio|pilates|personal trainer|boxing club)\b/i },
  { id: 'salon', re: /\b(salon|barber|spa\b|beauty parlou?r|nail studio|hair studio|makeup artist)\b/i },
  { id: 'law', re: /\b(law firm|lawyer|lawyers|advocate|advocates|attorney|solicitor|legal services)\b/i },
  { id: 'realestate', re: /\b(real estate|realtor|property dealer|property consultant|builder and developer|flats for (sale|rent)|properties for)\b/i },
  { id: 'coaching', re: /\b(coaching (institute|class|centre|center)|tuition (class|centre|center)|coaching|tuitions?|jee|neet|exam preparation)\b/i },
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

const BASIS = 'Researched 3 Dec 2026 from published roundups and guides by agencies and software vendors. Patterns only; their statistics were not independently verified, so none is used here.'

const RESTAURANT: CategoryPlaybook = {
  id: 'restaurant', label: 'Restaurant or cafe', basis: BASIS,
  bestDo: [
    'Make the food look appealing before asking for anything: real, well lit photographs of the dishes lead the page.',
    'Put the menu on the page as text a phone can read and search, never only as a PDF, with clear addresses such as /menu and /reservations.',
    'Give booking or ordering a prominent button that is easy to tap, in the header and on the first screen.',
    'Show hours, address and how to book or order without scrolling.',
  ],
  storyline: [
    { part: 'First screen', for: 'a strong photograph of the food or room, the place and cuisine in one line, and the book or order button.' },
    { part: 'The menu', for: 'real dishes grouped by course with prices, easy to scan on a phone, with drinks separate when there are any.' },
    { part: 'The place and the people', for: 'a short, specific story: the kitchen, the cook, what the room feels like.' },
    { part: 'Private events or catering', for: 'only when the owner offers it, with how to ask.' },
    { part: 'Visit', for: 'hours, address, map, phone, parking, and how to book.' },
  ],
  trust: ['Real photographs of real dishes', 'Hours and address that are correct', 'A named signature dish people come for', 'Real reviews only, with the platform named'],
  action: 'Book a table or order, whichever the owner actually offers. Never promise delivery or online ordering that is not set up.',
  look: { feel: 'warm and appetising, matched to the cuisine and the price level; the food is the colour', imagery: 'real dishes close up, hands, steam, the room at the time of day it is busiest', type: 'an expressive display face with a quiet, readable text face', motion: 'slow soft reveals; nothing that delays seeing the menu' },
  interactions: ['a menu with category tabs', 'an open-now line from the opening hours', 'a one-tap book or call button on phones'],
  voice: 'specific, sensory and brief. Names the ingredients and the place.',
  avoid: ['a PDF-only menu', 'generic stock food photography', 'a long unbroken menu with no grouping', 'a booking button hidden below the fold', 'invented awards or review counts'],
  wishlist: ['menu with category tabs', 'open-now indicator', 'sticky mobile booking bar'],
}

const BAKERY: CategoryPlaybook = {
  id: 'bakery', label: 'Bakery or cake shop',
  basis: 'Written 7 Dec 2026. Local goods and units were checked against a long-running Pune bakery\'s published menu.',
  bestDo: [
    'Lead with the things people queue for, named as locals name them, with close photographs.',
    'Show the range as a readable list grouped the way the counter is (biscuits, cakes, breads, savouries), with the weight or piece it is sold by.',
    'Say when to come: opening hours, any afternoon break, the weekly day off, and what sells out early.',
    'Make ordering a cake for a date easy: how much notice, eggless or not, how to ask.',
  ],
  storyline: [
    { part: 'First screen', for: 'what this bakery is known for, where it is, and when it is open.' },
    { part: 'From the oven', for: 'the range, grouped, with how each is sold. Prices only if the owner gave them.' },
    { part: 'Cakes to order', for: 'only when offered: notice needed and how to ask.' },
    { part: 'The bakery', for: 'a short, true story of the shop and the people.' },
    { part: 'Visit', for: 'hours, address, phone, and delivery partners only if the owner named them.' },
  ],
  trust: ['Real photographs of the counter and the goods', 'Correct hours and address', 'The signature item named', 'Real reviews only'],
  action: 'Visit or order, whichever the owner offers. Never promise delivery or online ordering that is not set up.',
  look: { feel: 'warm, plain and a little nostalgic; the colour of baked things', imagery: 'trays, paper bags, biscuits by weight, the counter in morning light', type: 'a friendly serif for headings, a very readable text face', motion: 'gentle reveals only' },
  interactions: ['a price list grouped by kind', 'an open-now line from the hours', 'a one-tap call or WhatsApp button'],
  voice: 'neighbourly and specific. Names the items as customers ask for them.',
  avoid: ['foreign items the shop does not sell', 'dollar prices outside the United States', 'subscription style pricing', 'invented awards or review counts'],
  wishlist: ['price list by kind', 'open-now indicator'],
}

const FITNESS: CategoryPlaybook = {
  id: 'fitness', label: 'Gym or fitness studio', basis: BASIS,
  bestDo: [
    'Treat the free trial or first class as the main job of the site: almost nobody buys a membership straight from a web page, they book a trial, visit and decide there.',
    'Show the timetable and the prices openly. Visitors who cannot find pricing leave.',
    'Put location and opening hours at the top of the screen, and keep the schedule page fast on a phone.',
    'Stack the reasons to try it: free trial, clear cancellation terms, honest prices. Put a few real testimonials beside the trial button, where doubt is highest.',
  ],
  storyline: [
    { part: 'First screen', for: 'an energetic real photograph, one promise, the free trial button, and where and when.' },
    { part: 'Classes and programmes', for: 'who each is for and the level, in plain words.' },
    { part: 'Timetable', for: 'this week at a glance, filterable by day and class, readable on a phone.' },
    { part: 'Coaches', for: 'faces, names and a line each about how they train people.' },
    { part: 'Plans and prices', for: 'plain tiers with what is included and how to pause or cancel.' },
    { part: 'Visit', for: 'address, hours, map, phone and WhatsApp.' },
  ],
  trust: ['Real member photographs with permission', 'Coach qualifications the owner actually has', 'Clear cancellation terms', 'Real testimonials near the trial button'],
  action: 'Book a free trial or first class, always visible, on a phone as a fixed button.',
  look: { feel: 'confident and energetic, high contrast, strong type; clean enough that the timetable stays readable', imagery: 'real people mid-movement in the actual space, not models', type: 'a bold grotesque display face with a clean text face', motion: 'quick and purposeful, never in the way of the timetable' },
  interactions: ['a weekly timetable with filters', 'a plan comparison', 'a one-tap trial booking'],
  voice: 'direct and encouraging; short sentences; no shaming and no transformation promises.',
  avoid: ['stock models', 'hidden prices', 'a schedule locked in an image or PDF', 'before and after claims the owner cannot back up', 'slow pages on mobile'],
  wishlist: ['weekly timetable with filters', 'plan comparison', 'sticky mobile booking bar'],
}

const SALON: CategoryPlaybook = {
  id: 'salon', label: 'Salon, barber or spa', basis: BASIS,
  bestDo: [
    'Include online booking and a clear service menu with time and price for each service.',
    'Introduce the stylists: a portrait, a name and what each is best at.',
    'Let calm, high quality imagery and a restrained palette carry the design; the work and the space sell the visit.',
    'Keep it minimal when the service list is long, so the services are what the eye finds.',
  ],
  storyline: [
    { part: 'First screen', for: 'a real photograph of the work or the space, a calm promise, and the book button.' },
    { part: 'Services and prices', for: 'named plainly, grouped, with time and price.' },
    { part: 'The work', for: 'a gallery of real results, cropped well.' },
    { part: 'The team', for: 'portraits and specialities, so people can choose who to book.' },
    { part: 'Visit', for: 'address, hours, map, phone and booking.' },
  ],
  trust: ['Real photographs of real work', 'Real client reviews', 'Hygiene practices stated plainly', 'Stylist names and specialities'],
  action: 'Book an appointment, with the stylist and service chosen where the owner offers it.',
  look: { feel: 'refined and calm, a little luxurious, matched to the price level; neutral palette with one considered accent', imagery: 'soft light, textures, close crops of real work and the space', type: 'an elegant display face with a light text face', motion: 'slow and smooth' },
  interactions: ['a service menu with price and time', 'a results gallery', 'a stylist chooser at booking'],
  voice: 'calm, confident and personal; never pushy.',
  avoid: ['stock photography', 'hidden prices', 'a cluttered gallery', 'invented reviews', 'busy gradients and sparkle'],
  wishlist: ['service menu with price and time', 'results gallery', 'stylist profile card', 'sticky mobile booking bar'],
}

const COACHING: CategoryPlaybook = {
  id: 'coaching', label: 'Coaching institute or tuition centre', basis: BASIS,
  bestDo: [
    'Show the teachers as real people: photograph, qualifications, years of teaching, and which batches each handles.',
    'Make batches easy to find: weekday, weekend and online separated, with timings and seats.',
    'List fees openly per subject or package, even approximately. It cuts price-only phone calls and builds trust.',
    'Show results honestly: past years, the exam, and what share of the batch they cover, only if the owner gives them.',
    'Keep the enquiry short, with WhatsApp as a first-class option; parents prefer it to long forms.',
  ],
  storyline: [
    { part: 'First screen', for: 'what is taught, to whom, and the enquiry or demo class button, with WhatsApp beside it.' },
    { part: 'Courses and batches', for: 'class, subject, timings, mode and seats, easy to scan.' },
    { part: 'Faculty', for: 'photograph, qualifications and experience of each teacher.' },
    { part: 'Results', for: 'only real, dated results, with the exam named.' },
    { part: 'Fees', for: 'a plain fee table per course and how to pay in instalments if offered.' },
    { part: 'Questions parents ask', for: 'demo class, test series, doubt sessions, attendance, how progress is shared.' },
    { part: 'Visit', for: 'address, how to reach it, timings, phone and WhatsApp.' },
  ],
  trust: ['Real faculty profiles', 'Dated, specific results the owner provides', 'Transparent fees', 'A free demo class'],
  action: 'Book a free demo class or send an enquiry on WhatsApp, always visible on a phone.',
  look: { feel: 'clear, trustworthy and organised; bright and friendly rather than corporate; strong hierarchy so parents can scan', imagery: 'real classrooms and teachers, students with permission', type: 'a friendly sans for text with a confident display face', motion: 'minimal; nothing that slows the fee or batch tables' },
  interactions: ['a batch finder by class and subject', 'a fee table', 'a one-tap WhatsApp enquiry'],
  voice: 'plain, specific and reassuring. Speaks to a parent who wants to know the teacher, the timing and the cost.',
  avoid: ['invented topper lists or pass rates', 'stock photos of students', 'a twelve-field enquiry form', 'fees hidden behind a call', 'guarantees of marks or ranks'],
  wishlist: ['batch finder', 'faculty profile card', 'fee table', 'sticky mobile enquiry bar'],
}

const LAW: CategoryPlaybook = {
  id: 'law', label: 'Law firm or advocate', basis: BASIS,
  bestDo: [
    'Build trust before anything else: restrained design, real photographs of the lawyers and the office, and no dated sliders or generic stock images.',
    'Say who the firm serves and for what: the practice areas as plain problems people have, with a clear niche when there is one.',
    'Keep the contact form short and make it obvious how to reach the firm, with a phone number and a first consultation step.',
    'Be fast and secure: https, quick load, mobile first.',
  ],
  storyline: [
    { part: 'First screen', for: 'who the firm helps and with what, in one plain sentence, and the consultation button.' },
    { part: 'Practice areas', for: 'each as a problem and how the firm helps, in plain words.' },
    { part: 'The lawyers', for: 'photograph, name, qualifications, bar enrolment and what each handles.' },
    { part: 'How a first consultation works', for: 'what to bring, how long it takes, what it costs or that it is free, and what happens next.' },
    { part: 'Questions', for: 'cost, timing, confidentiality, how cases are handled.' },
    { part: 'Contact', for: 'address, phone, a short form, hours.' },
  ],
  trust: ['Real lawyer profiles with qualifications', 'Bar enrolment and memberships the lawyers actually hold', 'Plain statements about confidentiality', 'No guarantees of outcomes'],
  action: 'Book a first consultation, with a phone number beside it.',
  look: { feel: 'restrained, serious and calm; navy, slate or deep green with generous white space; no flourish', imagery: 'real people and the real office, traditional photography', type: 'a classic serif or refined grotesque for headlines with a clean text face', motion: 'almost none' },
  interactions: ['a short consultation request form', 'a practice area list', 'click to call'],
  voice: 'measured, plain and respectful. No legalese for its own sake and no promises about results.',
  avoid: ['sliders', 'generic stock photos of gavels and scales', 'guaranteed outcomes', 'invented case results', 'long intake forms'],
  wishlist: ['lawyer profile card', 'consultation steps', 'practice area list', 'sticky mobile call bar'],
}

const REALESTATE: CategoryPlaybook = {
  id: 'realestate', label: 'Real estate agent or builder', basis: BASIS,
  bestDo: [
    'Design for the phone first: over half of the visits are on a small screen.',
    'State plainly who the agent serves and where, and build trust before decoration.',
    'Publish neighbourhood information buyers can trust, and never show a property in a misleading light.',
    'Keep search on your own site where listings exist, and capture the visitor with a simple enquiry.',
  ],
  storyline: [
    { part: 'First screen', for: 'the area served, what the agent does, and the enquiry button with phone.' },
    { part: 'Featured properties', for: 'real listings with price, area, location and a clear photograph; only what exists.' },
    { part: 'Search or browse', for: 'by area, type and budget, when the owner has listings to show.' },
    { part: 'The agent or team', for: 'photograph, name, experience and the areas known best.' },
    { part: 'Neighbourhood guides', for: 'what it is like to live in each area the agent serves, from facts the owner gives.' },
    { part: 'Contact', for: 'phone, WhatsApp, office address and a short enquiry form.' },
  ],
  trust: ['Real listings and photographs', 'Registration and licence details the agent holds', 'Plain statements of who is served and where', 'Real reviews only'],
  action: 'Enquire about a property or book a viewing, with phone and WhatsApp always at hand.',
  look: { feel: 'clean and confident, photograph-led, calm colours that let the properties stand out', imagery: 'real, honest property photographs in natural light', type: 'a modern grotesque for headings with a clear text face', motion: 'subtle; fast image loading matters more' },
  interactions: ['a property search with filters', 'a viewing request', 'a one-tap WhatsApp enquiry'],
  voice: 'clear, local and honest. States what a property is, not what it could be.',
  avoid: ['misleading photographs', 'invented listings, prices or sold counts', 'stock houses', 'slow image galleries', 'forms that ask for too much'],
  wishlist: ['property card', 'property search with filters', 'agent profile card', 'sticky mobile enquiry bar'],
}

export const PLAYBOOKS: Record<string, CategoryPlaybook> = { dental: DENTAL, bakery: BAKERY, restaurant: RESTAURANT, fitness: FITNESS, salon: SALON, coaching: COACHING, law: LAW, realestate: REALESTATE }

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
