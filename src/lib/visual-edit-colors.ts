// Colour chips for the Select strip.
//
// The chips used to paint `hsl(var(--token, 0 0% 50%))`. A page that does not
// define the shadcn tokens (most generated sites) fell back to the same grey
// for every chip, so twelve chips looked identical and picking one did
// nothing. The preview bridge now reports what the page really uses (computed
// colours, and which tokens resolve to a colour). This module turns that
// report into the chips to show. Pure, so it is tested without a browser.

export interface Rgba { r: number; g: number; b: number; a: number }

/** What the bridge sends back for 'wyber-sample-colors'. */
export interface ColorSample {
  /** token name (no leading --) → computed CSS colour, or null when the page does not define it */
  tokens: Record<string, string | null>
  /** computed `color` values seen on visible text, most used first (counts included) */
  text: Array<{ css: string; n: number }>
  /** computed `background-color` values seen on visible boxes, most used first */
  bg: Array<{ css: string; n: number }>
}

export type ChipProp = 'text' | 'bg'

export interface ColorChip {
  /** value passed to applyColor: a semantic token ('primary') or an arbitrary value ('[#c2410c]') */
  token: string
  /** the real colour to paint, always a concrete rgb()/hex string */
  css: string
  /** short name for the tooltip */
  label: string
  source: 'token' | 'page'
}

/** Tokens offered for each property, in display order (same lists the strip always had). */
export const CHIP_TOKENS: Record<ChipProp, readonly string[]> = {
  text: ['foreground', 'muted-foreground', 'primary', 'accent-foreground', 'destructive'],
  bg: ['background', 'card', 'muted', 'primary', 'secondary', 'accent'],
}

const MAX_CHIPS = 6

/** Parse rgb()/rgba() as the browser reports computed colours, plus #rgb/#rrggbb. */
export function parseCssColor(input: string | null | undefined): Rgba | null {
  if (!input) return null
  const s = input.trim().toLowerCase()
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  let m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
  if (m) {
    let a = 1
    if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    const r = Math.round(+m[1]), g = Math.round(+m[2]), b = Math.round(+m[3])
    if ([r, g, b, a].some(n => !Number.isFinite(n))) return null
    return { r: clamp255(r), g: clamp255(g), b: clamp255(b), a: Math.min(1, Math.max(0, a)) }
  }
  m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (m) {
    const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1]
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }
  }
  return null
}

const clamp255 = (n: number) => Math.min(255, Math.max(0, n))

export function toHex({ r, g, b }: Rgba): string {
  return '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('')
}

const sameColor = (a: Rgba, b: Rgba) => a.r === b.r && a.g === b.g && a.b === b.b

/**
 * Turn the bridge's report into the chips for one property.
 *  - a token the page does not define (or that resolves to nothing visible) is dropped, never greyed;
 *  - colours the page really uses fill the remaining slots, de-duplicated;
 *  - no chip ever carries a fallback colour: every `css` is a parsed real colour.
 */
export function buildColorChips(sample: ColorSample | null | undefined, prop: ChipProp): ColorChip[] {
  if (!sample) return []
  const chips: ColorChip[] = []
  const seen: Rgba[] = []
  const take = (c: Rgba) => !seen.some(s => sameColor(s, c)) && (seen.push(c), true)

  for (const name of CHIP_TOKENS[prop]) {
    const c = parseCssColor(sample.tokens?.[name])
    if (!c || c.a === 0) continue
    if (!take(c)) continue
    chips.push({ token: name, css: toHex(c), label: name.replace(/-/g, ' '), source: 'token' })
  }

  const used = (prop === 'text' ? sample.text : sample.bg) ?? []
  for (const entry of used) {
    if (chips.length >= MAX_CHIPS) break
    const c = parseCssColor(entry.css)
    if (!c || c.a < 0.5) continue // transparent boxes are not a colour to offer
    if (!take(c)) continue
    const hex = toHex(c)
    chips.push({ token: `[${hex}]`, css: hex, label: hex, source: 'page' })
  }
  return chips.slice(0, MAX_CHIPS)
}
