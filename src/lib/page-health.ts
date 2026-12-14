// Live page health for the element picked in the preview: the checks that matter most to a visitor, run on what the browser really
// computed (real colours, real size), not on the source. Pure: the preview reports the facts, this decides what they mean.
import { contrastRatio } from './color-contrast'
import { parseCssColor, toHex, type Rgba } from './visual-edit-colors'

export interface HealthInput {
  tag: string
  /** the element's own text (empty when it has none) */
  text: string
  /** computed text colour, as the browser reports it */
  fg: string | null
  /** the colour really behind the text (semi-transparent layers already combined), or null when it cannot be known */
  bg: string | null
  /** a picture or gradient sits behind the text, so no single background colour exists */
  bgImage: boolean
  fontSize: number | null
  bold: boolean
  w: number
  h: number
  interactive: boolean
  /** a link or button that flows inside a line of text is exempt from the minimum size */
  inline: boolean
  /** the accessible name: aria-label, text, alt or title */
  name: string
  isImg: boolean
  hasAlt: boolean
  inputType?: string | null
  inputName?: string | null
}

export type FindingCode = 'contrast-low' | 'contrast-image' | 'target-small' | 'img-no-alt' | 'no-name' | 'personal-field'
export interface Finding { code: FindingCode; level: 'warn' | 'info'; ratio?: number; need?: number; w?: number; h?: number; kind?: string }

/** WCAG 2.2 AA: text needs 4.5:1, large text (24 px, or 18.66 px bold) needs 3:1. Target size minimum is 24 by 24 CSS px. */
export const MIN_TARGET = 24
export function neededContrast(fontSize: number | null, bold: boolean): number {
  const px = fontSize ?? 16
  return px >= 24 || (bold && px >= 18.66) ? 3 : 4.5
}

const over = (top: Rgba, under: Rgba): Rgba => {
  const a = top.a + under.a * (1 - top.a)
  if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 }
  const mix = (t: number, u: number) => Math.round((t * top.a + u * under.a * (1 - top.a)) / a)
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a }
}

/** The ratio between two CSS colours, text colour first. Null when either cannot be read. Floored to one decimal so 4.49 is never shown as 4.5. */
export function ratioBetween(fg: string | null, bg: string | null): number | null {
  const f = parseCssColor(fg), b = parseCssColor(bg)
  if (!f || !b || b.a < 0.99) return null
  const solid = f.a < 1 ? over(f, b) : f
  return Math.floor(contrastRatio(toHex(solid), toHex(b)) * 10) / 10
}

const PERSONAL: Array<[RegExp, string]> = [
  [/email/i, 'an email address'], [/phone|mobile|tel/i, 'a phone number'], [/address|street|pin|zip|postal/i, 'an address'],
  [/birth|dob/i, 'a date of birth'], [/aadhaar|aadhar|passport|pan\b/i, 'an ID number'],
]

export function checkHealth(h: HealthInput): Finding[] {
  const out: Finding[] = []
  const hasText = h.text.trim().length > 0
  if (hasText && h.fg) {
    if (h.bgImage) out.push({ code: 'contrast-image', level: 'info' })
    else if (h.bg) {
      const ratio = ratioBetween(h.fg, h.bg)
      const need = neededContrast(h.fontSize, h.bold)
      if (ratio !== null && ratio < need) out.push({ code: 'contrast-low', level: 'warn', ratio, need })
    }
  }
  if (h.interactive && !h.inline && h.w > 0 && h.h > 0 && Math.min(h.w, h.h) < MIN_TARGET) {
    out.push({ code: 'target-small', level: 'warn', w: Math.round(h.w), h: Math.round(h.h) })
  }
  if (h.isImg && !h.hasAlt) out.push({ code: 'img-no-alt', level: 'warn' })
  if (h.interactive && !h.isImg && (h.tag === 'a' || h.tag === 'button') && !h.name.trim()) out.push({ code: 'no-name', level: 'warn' })
  if (h.tag === 'input' || h.tag === 'textarea') {
    const key = `${h.inputType ?? ''} ${h.inputName ?? ''}`
    const hit = h.inputType === 'email' ? 'an email address' : h.inputType === 'tel' ? 'a phone number' : PERSONAL.find(([re]) => re.test(key))?.[1]
    if (hit) out.push({ code: 'personal-field', level: 'info', kind: hit })
  }
  return out
}

/** For one colour chip: would picking it leave the text readable? Null when the other side of the pair is unknown. */
export function chipContrast(prop: 'text' | 'bg', chipCss: string, h: Pick<HealthInput, 'fg' | 'bg' | 'bgImage' | 'fontSize' | 'bold' | 'text'>): { ratio: number; need: number; passes: boolean } | null {
  if (!h.text.trim()) return null
  const need = neededContrast(h.fontSize, h.bold)
  const ratio = prop === 'text' ? (h.bgImage ? null : ratioBetween(chipCss, h.bg)) : ratioBetween(h.fg, chipCss)
  return ratio === null ? null : { ratio, need, passes: ratio >= need }
}
