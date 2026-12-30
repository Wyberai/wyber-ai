// What an app already says about itself: its priced items and its headings. Used to make a price list and an ad sheet
// from the person's own words only. Nothing is written for them and nothing is guessed.
type Files = Record<string, unknown>

// Headings an app shows when something fails or is missing are not words to sell with.
const NOT_A_PITCH = /something went wrong|not found|page not|\berror\b|\bloading\b|\boops\b|\b404\b/i

const sources = (files: Files) => Object.entries(files)
  .filter(([p]) => /\.(tsx|jsx|ts|js|html)$/.test(p) && !/(^|\/)(wyber-|connectors?\b)/i.test(p))
  .map(([, v]) => typeof v === 'string' ? v : String((v as { content?: unknown } | null)?.content ?? ''))

const field = (object: string, names: string) => {
  const m = object.match(new RegExp(`\\b(?:${names})\\s*:\\s*(?:(["'\`])((?:\\\\.|(?!\\1)[^\\\\\\n])*)\\1|(\\d[\\d_]*(?:\\.\\d+)?))`))
  return m ? (m[2] ?? m[3] ?? '').replace(/\\(.)/g, '$1').trim() : ''
}

export interface Priced { name: string; price: string }

export function pricedItems(files: Files): Priced[] {
  const found = new Map<string, Priced>()
  for (const text of sources(files)) {
    for (const [object] of text.matchAll(/\{[^{}]*\}/g)) {
      const name = field(object, 'name|title|label'), price = field(object, 'price|amount|cost|rate')
      if (name && price && /\d/.test(price) && !price.includes('${') && !found.has(name)) found.set(name, { name, price })
    }
  }
  return [...found.values()].slice(0, 200)
}

/** Text written directly inside headings, so it reads as the visitor sees it. Anything built from code is skipped. */
export function headings(files: Files): string[] {
  const found = new Set<string>()
  for (const text of sources(files)) {
    for (const m of text.matchAll(/<(h[1-3])\b[^<>]*(?:\{[^{}]*\}[^<>]*)*>([^<>{}]+)<\/\1>/g)) {
      const words = m[2].replace(/&amp;/g, '&').replace(/&apos;|&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ').trim()
      if (words.length > 2 && !NOT_A_PITCH.test(words)) found.add(words)
    }
  }
  return [...found]
}

export function priceList(name: string, items: Priced[]): string {
  return `# ${name}\n\n## Price list\n\n${items.map(i => `- **${i.name.replace(/\*/g, '')}**: ${i.price}`).join('\n')}\n`
}

// Google's limits for a responsive search ad.
export const HEADLINE_MAX = 30, DESCRIPTION_MAX = 90
const unique = (list: string[], max: number, length: number) => [...new Set(list.map(s => s.trim()).filter(s => s && s.length <= length))].slice(0, max)
const cell = (s: string) => `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`

/** Headlines and descriptions that fit, taken from the app. Longer lines are left out rather than cut mid-word. */
export function adSheet(name: string, files: Files): { csv: string; headlines: number; descriptions: number } {
  const titles = headings(files), items = pricedItems(files)
  const headlines = unique([name, ...titles, ...items.map(i => i.name)], 15, HEADLINE_MAX)
  const descriptions = unique([...titles.filter(t => t.length > HEADLINE_MAX), ...items.map(i => `${i.name}: ${i.price}`)], 4, DESCRIPTION_MAX)
  const rows = [...headlines.map((h, i) => ['Headline', `${i + 1}`, h, `${h.length}`]), ...descriptions.map((d, i) => ['Description', `${i + 1}`, d, `${d.length}`])]
  return { csv: '\ufeff' + [['Type', 'Number', 'Text', 'Characters'], ...rows].map(r => r.map(cell).join(',')).join('\r\n'), headlines: headlines.length, descriptions: descriptions.length }
}
