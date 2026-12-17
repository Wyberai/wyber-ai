// The facts of a business, read from what its published site SAYS, in a form a program can rely on: name, contact, address, opening hours,
// prices. And a check of the structured data (JSON-LD) the site already carries against those same words.
//
// The one rule: nothing is invented. A fact is listed only if it was found on the page, with the words it was found in (evidence).
// What could not be read is left out and named under `missing`, so an assistant never repeats a guess as if the owner had said it.
// No AI is used: it is plain reading, so it costs nothing, gives the same answer twice, and can be tested.
//
// Input is the publish-time snapshot (lib/seo/static-snapshot.ts: allowlisted tags only) and the page's own HTML for its head.

export const FACTS_SCHEMA = 'wyber-facts/1'
export const FACTS_FILE = 'business-facts.json'

export type Source = 'link' | 'json-ld' | 'page' | 'meta'
export interface Found<T> { value: T; source: Source; evidence: string }

export interface ParsedHours { days: string[]; opens: string; closes: string }
export interface Offer { name: string; amount: number; currency: string; from: boolean; currencyGuessed: boolean; evidence: string }

export interface Facts {
  schema: typeof FACTS_SCHEMA
  generatedAt: string
  url: string
  name?: Found<string>
  description?: Found<string>
  phones: Found<string>[]
  whatsapp?: Found<string>
  emails: Found<string>[]
  address?: Found<string>
  hours: { text: string; parsed?: ParsedHours; evidence: string }[]
  offers: Offer[]
  social: { network: string; url: string }[]
  /** Things an owner should fix, in plain words. Never blocks anything. */
  problems: string[]
  /** What was not found on the page, so nobody fills the gap with a guess. */
  missing: string[]
  /** Structured data to add to the page when it carries none of its own. Built only from the facts above. */
  jsonLd?: Record<string, unknown>
  jsonLdNeeded: boolean
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const DAY_KEY: Record<string, number> = { mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, weds: 2, wednesday: 2, thu: 3, thur: 3, thurs: 3, thursday: 3, fri: 4, friday: 4, sat: 5, saturday: 5, sun: 6, sunday: 6 }

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
const strip = (s: string) => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const short = (s: string, n = 140) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const digits = (s: string) => s.replace(/\D/g, '')

interface Anchor { href: string; text: string }
interface Line { text: string; tag: string }

/** The snapshot as lines of text (one per paragraph, list item, table row, heading, address) and its links. */
export function readSnapshot(snapshot: string): { lines: Line[]; anchors: Anchor[]; addresses: string[] } {
  const anchors: Anchor[] = [...snapshot.matchAll(/<a href="([^"]*)">([\s\S]*?)<\/a>/gi)].map(m => ({ href: decode(m[1]), text: strip(m[2]) }))
  const addresses = [...snapshot.matchAll(/<address>([\s\S]*?)<\/address>/gi)].map(m => strip(m[1].replace(/<br>/gi, ', '))).filter(Boolean)
  const lines: Line[] = []
  const push = (tag: string, html: string) => { const t = strip(html.replace(/<br>/gi, ' ')); if (t) lines.push({ text: t, tag }) }
  // In page order. A table row reads as one line, so a name and its price stay together.
  const BLOCKS = /<tr>([\s\S]*?)<\/tr>|<(h[1-6]|p|li|dt|dd|address|blockquote|figcaption)>([\s\S]*?)<\/\2>/gi
  for (const m of snapshot.matchAll(BLOCKS)) {
    if (m[1] !== undefined) {
      const cells = [...m[1].matchAll(/<t[dh]>([\s\S]*?)<\/t[dh]>/gi)].map(c => strip(c[1])).filter(Boolean)
      if (cells.length) lines.push({ text: cells.join(' — '), tag: 'tr' })
    } else push(m[2].toLowerCase(), m[3])
  }
  return { lines, anchors, addresses }
}

// ---------- contact ----------

const PLACEHOLDER_HOST = /(^|\.)(example|test|invalid|localhost|yourdomain|yourbusiness|domain|email|company|mysite|website)\.(com|org|net|test|invalid|in)$|^(you|your|name|email|info|hello)@(email|example|domain|yourdomain)\./i
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
const PHONE = /(?<![\w@./-])(\+?\d{1,3}[\s.-]?)?(\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}(?![\w@-])/g

function plausiblePhone(raw: string): string | null {
  const d = digits(raw)
  if (d.length < 8 || d.length > 15) return null
  if (/^(\d)\1+$/.test(d)) return null // 0000000000, 1111111111
  if (/^(19|20)\d{2}[\s.-]?(19|20)\d{2}$/.test(raw.trim())) return null // a range of years
  return raw.trim().startsWith('+') ? '+' + d : raw.trim().replace(/\s+/g, ' ')
}

// ---------- hours ----------

const T = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?`
const TIME_RANGE = new RegExp(String.raw`${T}\s*(?:-|–|—|to|till|until)\s*${T}`, 'i')
const DAY_WORD = String.raw`(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)`
const DAY_RANGE = new RegExp(String.raw`\b(${DAY_WORD})\b\.?\s*(?:-|–|—|to|through|thru)\s*\b(${DAY_WORD})\b`, 'i')
const DAY_ONE = new RegExp(String.raw`\b(${DAY_WORD})\b`, 'gi')

function to24(h: string, m: string | undefined, ap: string | undefined): string | null {
  let hour = Number(h)
  const min = m ? Number(m) : 0
  if (Number.isNaN(hour) || min > 59) return null
  const p = ap?.toLowerCase().replace(/\./g, '')
  if (p === 'pm' && hour < 12) hour += 12
  if (p === 'am' && hour === 12) hour = 0
  if (hour > 24 || (hour === 24 && min > 0)) return null
  return `${String(hour % 24).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

export function parseHours(text: string): ParsedHours | null {
  const t = text.replace(/\s+/g, ' ')
  let days: number[] = []
  const range = DAY_RANGE.exec(t)
  if (range) {
    const a = DAY_KEY[range[1].toLowerCase().replace('.', '')]
    const b = DAY_KEY[range[2].toLowerCase().replace('.', '')]
    if (a === undefined || b === undefined) return null
    for (let i = a; ; i = (i + 1) % 7) { days.push(i); if (i === b) break }
  } else if (/\b(daily|every ?day|7 days|all days|seven days)\b/i.test(t)) days = [0, 1, 2, 3, 4, 5, 6]
  else if (/\bweekends?\b/i.test(t)) days = [5, 6]
  else if (/\bweekdays?\b/i.test(t)) days = [0, 1, 2, 3, 4]
  else {
    const found = [...t.matchAll(DAY_ONE)].map(m => DAY_KEY[m[1].toLowerCase().replace('.', '')]).filter(d => d !== undefined)
    days = [...new Set(found)]
  }
  if (!days.length) return null
  if (/\b(24 ?(hours|hrs|\/ ?7)|open 24)\b/i.test(t)) return { days: days.map(d => DAYS[d]), opens: '00:00', closes: '23:59' }
  const tr = TIME_RANGE.exec(t)
  if (!tr) return null
  // "9 - 7pm": the first time borrows the am/pm of a later one when it has none and would otherwise be after it.
  let ap1 = tr[3]
  const ap2 = tr[6]
  if (!ap1 && ap2) ap1 = Number(tr[1]) % 12 <= Number(tr[4]) % 12 ? ap2 : (ap2.toLowerCase().startsWith('p') ? 'am' : 'pm')
  const opens = to24(tr[1], tr[2], ap1)
  const closes = to24(tr[4], tr[5], ap2 ?? undefined)
  if (!opens || !closes) return null
  return { days: days.map(d => DAYS[d]), opens, closes }
}

const HOURS_LINE = new RegExp(String.raw`${DAY_WORD}|\b(daily|every ?day|weekends?|weekdays?)\b|24 ?(hours|hrs|\/ ?7)`, 'i')

// ---------- prices ----------

const CURRENCIES: [RegExp, string, boolean][] = [
  [/(?:₹|\bRs\.?|\bINR\b|\bRupees?\b)/, 'INR', false],
  [/\bAED\b|د\.إ/, 'AED', false],
  [/£|\bGBP\b/, 'GBP', false],
  [/€|\bEUR\b/, 'EUR', false],
  [/\bUSD\b|US\$/, 'USD', false],
  [/\$/, 'USD', true],
]
const AMOUNT = String.raw`(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?`
const PRICE = new RegExp(String.raw`(from|starting at|starts at|starting from|upto|up to)?\s*(₹|\bRs\.?|\bINR\b|\bAED\b|£|€|\bUSD\b|US\$|\$)\s?${AMOUNT}|${AMOUNT}\s?(\/-|₹|\bINR\b|\bAED\b|\bRs\b)`, 'gi')

function currencyOf(sym: string): { code: string; guessed: boolean } {
  for (const [re, code, guessed] of CURRENCIES) if (re.test(sym)) return { code, guessed }
  return { code: 'INR', guessed: true }
}

const PRICE_TEST = /(?:₹|\bRs\.?|\bINR\b|\bAED\b|£|€|\bUSD\b|US\$|\$)\s?\d/i

function readOffers(lines: Line[]): Offer[] {
  const out: Offer[] = []
  const seen = new Set<string>()
  let heading: { text: string; at: number } | null = null
  for (let at = 0; at < lines.length; at++) {
    const l = lines[at]
    if (/^(h[3-6]|dt)$/.test(l.tag) && !PRICE_TEST.test(l.text)) heading = { text: l.text.slice(0, 80), at }
    if (l.tag.startsWith('h') || l.text.length > 160) continue
    if (/\b(save|off|discount|was|worth|saved|cashback|emi|per month in|late fee|deposit)\b/i.test(l.text) && !/\bfrom\b/i.test(l.text)) continue
    PRICE.lastIndex = 0
    const m = PRICE.exec(l.text)
    if (!m) continue
    const lead = m[1]
    const sym = m[2] ?? m[8] ?? ''
    const amt = m[3] ?? m[6]
    const frac = m[4] ?? m[7]
    if (!amt) continue
    const amount = Number(amt.replace(/,/g, '') + (frac ? '.' + frac : ''))
    if (!Number.isFinite(amount) || amount <= 0) continue
    const { code, guessed } = currencyOf(sym)
    const before = l.text.slice(0, m.index).replace(/[\s\-–—:|·.,(]+$/g, '').trim()
    const after = l.text.slice(m.index + m[0].length).replace(/^[\s\-–—:|·.,)]+/g, '').replace(/^\/?\s*(per|a)\s+[a-z]+\b/i, '').trim()
    let name = (before.length >= 2 ? before : after).replace(/\s+/g, ' ').slice(0, 80)
    // A card often has the title in one element and the price in the next: a line that is only a price belongs to the title just above it.
    if (!/[A-Za-z\u0900-\u097F]{2}/.test(name) && heading && at - heading.at <= 3) name = heading.text
    if (!/[A-Za-z\u0900-\u097F]{2}/.test(name)) continue
    const key = `${name.toLowerCase()}|${amount}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name, amount, currency: code, from: !!lead, currencyGuessed: guessed, evidence: short(l.text) })
    if (out.length >= 40) break
  }
  return out
}

// ---------- existing structured data ----------

export interface JsonLdRead { nodes: Record<string, unknown>[]; invalid: number }

export function readJsonLd(html: string): JsonLdRead {
  const nodes: Record<string, unknown>[] = []
  let invalid = 0
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1].trim()) as unknown
      const list = Array.isArray(j) ? j : [j]
      for (const item of list) {
        if (!item || typeof item !== 'object') continue
        const o = item as Record<string, unknown>
        if (Array.isArray(o['@graph'])) for (const g of o['@graph']) { if (g && typeof g === 'object') nodes.push({ '@context': o['@context'], ...(g as Record<string, unknown>) }) }
        else nodes.push(o)
      }
    } catch { invalid++ }
  }
  return { nodes, invalid }
}

const ORG_TYPES = /^(Organization|LocalBusiness|Store|Restaurant|CafeOrCoffeeShop|BakeryOrPastry|Bakery|Dentist|MedicalBusiness|MedicalClinic|HealthAndBeautyBusiness|HairSalon|BeautySalon|DaySpa|GymOrHealthClub|SportsActivityLocation|ProfessionalService|LegalService|AccountingService|RealEstateAgent|AutoRepair|AutomotiveBusiness|FoodEstablishment|LodgingBusiness|Hotel|EducationalOrganization|School|Person|WebSite|Product|Service|Event|Article)$/

function typeOf(node: Record<string, unknown>): string {
  const t = node['@type']
  return Array.isArray(t) ? String(t[0] ?? '') : String(t ?? '')
}

// ---------- the whole thing ----------

export function extractFacts(input: { html?: string; snapshot?: string | null; url: string; now?: Date }): Facts {
  const html = input.html ?? ''
  const snap = input.snapshot ? readSnapshot(input.snapshot) : { lines: [] as Line[], anchors: [] as Anchor[], addresses: [] as string[] }
  const ld = readJsonLd(html)
  const org = ld.nodes.find(n => ORG_TYPES.test(typeOf(n)) && typeOf(n) !== 'WebSite') ?? ld.nodes.find(n => typeOf(n) === 'WebSite')
  const meta = (key: 'name' | 'property', val: string) => {
    const re1 = new RegExp(`<meta[^>]+${key}=["']${val}["'][^>]+content=["']([^"']*)["']`, 'i')
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${key}=["']${val}["']`, 'i')
    return decode((html.match(re1)?.[1] ?? html.match(re2)?.[1] ?? '').trim())
  }

  // name
  let name: Found<string> | undefined
  const ldName = typeof org?.name === 'string' ? org.name.trim() : ''
  const siteName = meta('property', 'og:site_name')
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '')
  if (ldName) name = { value: ldName, source: 'json-ld', evidence: short(ldName) }
  else if (siteName) name = { value: siteName, source: 'meta', evidence: short(siteName) }
  else if (title && !/^built with wyberai$/i.test(title)) { const first = title.split(/\s[|\-–—·]\s/)[0].trim(); if (first.length >= 2) name = { value: first, source: 'meta', evidence: short(title) } }

  const descText = meta('name', 'description')
  const description: Found<string> | undefined = descText ? { value: descText, source: 'meta', evidence: short(descText) } : undefined

  // phones, WhatsApp, emails, social from links first (the most reliable), then plain text
  const phones: Found<string>[] = []
  const addPhone = (value: string | null, source: Source, evidence: string) => {
    if (!value) return
    if (phones.some(p => digits(p.value).slice(-9) === digits(value).slice(-9))) return
    phones.push({ value, source, evidence: short(evidence) })
  }
  let whatsapp: Found<string> | undefined
  const emails: Found<string>[] = []
  const addEmail = (value: string, source: Source, evidence: string) => {
    const e = value.trim().toLowerCase()
    const host = e.split('@')[1] ?? ''
    if (!host || PLACEHOLDER_HOST.test(host) || PLACEHOLDER_HOST.test(e) || /wyberai\./.test(host) || emails.some(x => x.value === e)) return
    emails.push({ value: e, source, evidence: short(evidence) })
  }
  const social: Facts['social'] = []
  const NETWORKS: [RegExp, string][] = [[/facebook\.com\//i, 'facebook'], [/instagram\.com\//i, 'instagram'], [/linkedin\.com\//i, 'linkedin'], [/(youtube\.com|youtu\.be)\//i, 'youtube'], [/(twitter\.com|x\.com)\//i, 'x']]
  for (const a of snap.anchors) {
    const h = a.href
    if (/^tel:/i.test(h)) addPhone(plausiblePhone(decodeURIComponent(h.slice(4))), 'link', `${a.text} (${h})`)
    else if (/^mailto:/i.test(h)) addEmail(decodeURIComponent(h.slice(7).split('?')[0]), 'link', `${a.text} (${h})`)
    else if (/(wa\.me\/|api\.whatsapp\.com\/send)/i.test(h)) {
      const n = /(?:wa\.me\/|phone=)(\d{8,15})/i.exec(h)?.[1]
      if (n && !whatsapp) whatsapp = { value: '+' + n, source: 'link', evidence: short(`${a.text} (${h})`) }
    } else {
      for (const [re, net] of NETWORKS) if (re.test(h) && !social.some(s => s.network === net)) social.push({ network: net, url: h })
    }
  }
  for (const l of snap.lines) {
    const hint = /\b(phone|call|tel|mobile|contact|whats ?app|reach us)\b/i.test(l.text)
    if (hint) for (const m of l.text.matchAll(PHONE)) addPhone(plausiblePhone(m[0]), 'page', l.text)
    for (const m of l.text.matchAll(EMAIL)) addEmail(m[0], 'page', l.text)
  }
  if (typeof org?.telephone === 'string') addPhone(plausiblePhone(org.telephone), 'json-ld', org.telephone)
  if (typeof org?.email === 'string') addEmail(org.email, 'json-ld', org.email)

  // address
  let address: Found<string> | undefined
  if (snap.addresses[0]) address = { value: snap.addresses[0], source: 'page', evidence: short(snap.addresses[0]) }
  if (!address) {
    for (let i = 0; i < snap.lines.length && !address; i++) {
      const l = snap.lines[i]
      const labelled = /^(address|visit us|find us|location|our address|where to find us|store address)\s*[:\-–—]\s*(.{12,180})$/i.exec(l.text)
      if (labelled) address = { value: labelled[2].trim(), source: 'page', evidence: short(l.text) }
      else if (/^(address|visit us|find us|location|our address|where to find us)$/i.test(l.text) && snap.lines[i + 1] && snap.lines[i + 1].text.length >= 12 && snap.lines[i + 1].text.length <= 180 && !snap.lines[i + 1].tag.startsWith('h')) address = { value: snap.lines[i + 1].text, source: 'page', evidence: short(`${l.text}: ${snap.lines[i + 1].text}`) }
    }
  }
  if (!address && org?.address) {
    const a = org.address
    const text = typeof a === 'string' ? a : a && typeof a === 'object' ? [(a as Record<string, unknown>).streetAddress, (a as Record<string, unknown>).addressLocality, (a as Record<string, unknown>).addressRegion, (a as Record<string, unknown>).postalCode].filter(x => typeof x === 'string' && x).join(', ') : ''
    if (text) address = { value: text, source: 'json-ld', evidence: short(text) }
  }

  // hours: a line that names days or says "daily" and carries a time
  const hours: Facts['hours'] = []
  for (const l of snap.lines) {
    if (l.tag.startsWith('h') || l.text.length > 140) continue
    if (!HOURS_LINE.test(l.text) || (!/\d/.test(l.text) && !/\bclosed\b/i.test(l.text))) continue
    if (/\b(order|delivery|within|days? (of|to)|refund|return|warranty)\b/i.test(l.text) && !/\b(open|hours|timing)\b/i.test(l.text)) continue
    const parsed = parseHours(l.text)
    if (!parsed && !/\b(open|hours|timing|opening|closed)\b/i.test(l.text)) continue
    if (hours.some(h => h.text === l.text)) continue
    hours.push({ text: l.text, ...(parsed ? { parsed } : {}), evidence: short(l.text) })
    if (hours.length >= 8) break
  }

  const offers = readOffers(snap.lines)

  // checks on the structured data the page already carries
  const problems: string[] = []
  if (ld.invalid) problems.push(`${ld.invalid} structured-data block${ld.invalid > 1 ? 's' : ''} could not be read (not valid JSON), so search and assistants ignore ${ld.invalid > 1 ? 'them' : 'it'}.`)
  for (const n of ld.nodes) {
    const t = typeOf(n)
    if (!n['@context']) problems.push(`Structured data of type ${t || 'unknown'} has no @context.`)
    if (!t) problems.push('A structured-data block has no @type.')
    if (ORG_TYPES.test(t) && !['WebSite', 'Article', 'Event', 'Product', 'Service'].includes(t) && !n.name) problems.push(`The ${t} structured data has no name.`)
    if (typeof n.url === 'string' && PLACEHOLDER_HOST.test(n.url.replace(/^https?:\/\//, '').split('/')[0])) problems.push(`The structured data points at a placeholder address (${n.url}).`)
  }
  if (org) {
    if (typeof org.telephone === 'string' && phones.some(p => p.source !== 'json-ld') && !phones.some(p => p.source !== 'json-ld' && digits(p.value).slice(-9) === digits(org.telephone as string).slice(-9))) problems.push(`The structured data gives the phone ${org.telephone}, which is not the number written on the page.`)
    if (typeof org.email === 'string' && emails.some(e => e.source !== 'json-ld') && !emails.some(e => e.source !== 'json-ld' && e.value === (org.email as string).toLowerCase())) problems.push(`The structured data gives the email ${org.email}, which is not the one written on the page.`)
  }
  if (input.snapshot && !phones.length && !emails.length && !whatsapp) problems.push('No phone number, email or WhatsApp link is written on the page, so an assistant cannot tell a customer how to reach the business.')

  const missing: string[] = []
  if (!name) missing.push('name')
  if (!phones.length && !whatsapp) missing.push('phone')
  if (!emails.length) missing.push('email')
  if (!address) missing.push('address')
  if (!hours.length) missing.push('opening hours')
  if (!offers.length) missing.push('prices')

  const facts: Facts = {
    schema: FACTS_SCHEMA,
    generatedAt: (input.now ?? new Date()).toISOString(),
    url: input.url,
    ...(name ? { name } : {}),
    ...(description ? { description } : {}),
    phones,
    ...(whatsapp ? { whatsapp } : {}),
    emails,
    ...(address ? { address } : {}),
    hours,
    offers,
    social,
    problems,
    missing,
    jsonLdNeeded: !ld.nodes.some(n => typeOf(n) && n['@context']),
  }
  if (facts.jsonLdNeeded) facts.jsonLd = buildJsonLd(facts)
  return facts
}

// ---------- what to add to the page ----------

/** Structured data built only from found facts. Returns undefined when there is not even a name. */
export function buildJsonLd(f: Facts): Record<string, unknown> | undefined {
  if (!f.name) return undefined
  const spec = f.hours.filter(h => h.parsed).map(h => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: h.parsed!.days, opens: h.parsed!.opens, closes: h.parsed!.closes }))
  const priced = f.offers.filter(o => !o.currencyGuessed).slice(0, 20)
  return {
    '@context': 'https://schema.org',
    '@type': f.phones.length || f.address || spec.length ? 'LocalBusiness' : 'Organization',
    name: f.name.value,
    url: f.url,
    ...(f.description ? { description: f.description.value } : {}),
    ...(f.phones[0] ? { telephone: f.phones[0].value } : {}),
    ...(f.emails[0] ? { email: f.emails[0].value } : {}),
    ...(f.address ? { address: { '@type': 'PostalAddress', streetAddress: f.address.value } } : {}),
    ...(spec.length ? { openingHoursSpecification: spec } : {}),
    ...(f.social.length ? { sameAs: f.social.map(s => s.url) } : {}),
    ...(priced.length ? { hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Prices', itemListElement: priced.map(o => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: o.name }, priceSpecification: { '@type': 'PriceSpecification', price: o.amount, priceCurrency: o.currency, ...(o.from ? { minPrice: o.amount } : {}) } })) } } : {}),
  }
}

/** A script element for the head: pure JSON with every "<" escaped, so nothing a page says can end the element early. */
export function jsonLdScript(ld: Record<string, unknown>): string {
  return `<script type="application/ld+json" data-wyber-facts>${JSON.stringify(ld).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}</script>`
}

/** Adds the built structured data to a page that has none. A page that already carries its own is never touched. */
export function withJsonLd(html: string, facts: Pick<Facts, 'jsonLd' | 'jsonLdNeeded'> | null | undefined): string {
  if (!facts?.jsonLdNeeded || !facts.jsonLd || html.includes('data-wyber-facts') || readJsonLd(html).nodes.some(n => n['@context'] && typeOf(n))) return html
  const tag = jsonLdScript(facts.jsonLd)
  return html.includes('</head>') ? html.replace('</head>', () => `${tag}</head>`) : tag + html
}

/** The facts as a short block of Markdown, for the top of llms.txt. Empty when nothing was found. */
export function factsToMarkdown(f: Facts): string {
  const out: string[] = []
  if (f.name) out.push(`- Name: ${f.name.value}`)
  f.phones.forEach(p => out.push(`- Phone: ${p.value}`))
  if (f.whatsapp) out.push(`- WhatsApp: ${f.whatsapp.value}`)
  f.emails.forEach(e => out.push(`- Email: ${e.value}`))
  if (f.address) out.push(`- Address: ${f.address.value}`)
  f.hours.forEach(h => out.push(`- Hours: ${h.text}`))
  if (f.offers.length) { out.push('- Prices:'); f.offers.slice(0, 20).forEach(o => out.push(`  - ${o.name}: ${o.from ? 'from ' : ''}${o.amount} ${o.currency}`)) }
  return out.length ? `## Facts\n\nTaken from what this site says. Anything not listed was not found on the site.\n\n${out.join('\n')}\n` : ''
}
