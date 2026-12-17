// Replacing the first screen of a page with a video or motion hero, keeping the page's own words, buttons and photo. Pure text edit.

import { GALLERY, type GalleryOption } from './component-gallery'

/** The motion heroes that take the same words as an ordinary hero. */
export const HERO_TARGETS = ['VideoHero', 'CinematicHero', 'AmbientHero', 'ScrollExpandHero', 'ProductStageHero', 'SplitVideoHero'] as const
const DARK = new Set(['VideoHero', 'CinematicHero', 'AmbientHero'])
export const TAKES_VIDEO = new Set(['VideoHero', 'ScrollExpandHero', 'SplitVideoHero', 'VideoShowcase'])

export type Element = { start: number; end: number; attrs: Record<string, string> }

/** Skips a quoted string starting at i and returns the index after it. */
function skipString(s: string, i: number): number {
  const quote = s[i]
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') j++
    else if (s[j] === quote) return j + 1
  }
  return s.length
}
/** Index after the brace that closes the one at i. */
function skipBraces(s: string, i: number): number {
  let depth = 0
  for (let j = i; j < s.length; j++) {
    if (s[j] === '"' || s[j] === "'" || s[j] === '`') { j = skipString(s, j) - 1; continue }
    if (s[j] === '{') depth++
    else if (s[j] === '}' && --depth === 0) return j + 1
  }
  return s.length
}

/** Reads a self-closing element `<Name a="x" b={y} c />`. Each attribute is returned as the code that gives its value. */
export function readElement(source: string, name: string): Element | null {
  const open = new RegExp(`<${name}(?![A-Za-z0-9_])`).exec(source)
  if (!open) return null
  const attrs: Record<string, string> = {}
  let i = open.index + open[0].length
  while (i < source.length) {
    if (/\s/.test(source[i])) { i++; continue }
    if (source.startsWith('/>', i)) return { start: open.index, end: i + 2, attrs }
    const key = /^[A-Za-z][\w-]*/.exec(source.slice(i))?.[0]
    if (!key) return null // a spread, a child or a closing tag: not something to rewrite blindly
    i += key.length
    if (source[i] !== '=') { attrs[key] = 'true'; continue }
    i++
    if (source[i] === '{') { const end = skipBraces(source, i); attrs[key] = source.slice(i + 1, end - 1).trim(); i = end }
    else if (source[i] === '"' || source[i] === "'") { const end = skipString(source, i); attrs[key] = JSON.stringify(source.slice(i + 1, end - 1)); i = end }
    else return null
  }
  return null
}

const ORDINARY = GALLERY.filter(o => !o.from && o.category === 'Hero').map(o => o.id)

export type HeroPlace = { id: string; element: Element }
export function immersiveHeroesOnPage(source: string): HeroPlace[] {
  return HERO_TARGETS.flatMap(id => { const element = readElement(source, id); return element ? [{ id, element }] : [] })
}
export const heroOnPage = (source: string): string | null => [...ORDINARY, ...HERO_TARGETS].find(id => readElement(source, id)) ?? null

/** The picture an ordinary hero was given, from media={<img src=... />}. */
function pictureOf(attrs: Record<string, string>): string | null {
  if (attrs.image) return attrs.image
  const img = attrs.media ? readElement(attrs.media, 'img') : null
  return img?.attrs.src ?? null
}

/** What an earlier version wrote, which printed the accent words twice. */
const JOINED = /^\[(.+?), .+\]\.filter\(Boolean\)\.join\(' '\)$/
/** Repairs pages saved with that mistake, wherever they are built. */
export const repairDoubledHeadline = (source: string): string => source.replace(/headline=\{\[([^,{}\]]+), [^{}\]]+\]\.filter\(Boolean\)\.join\(' '\)\}/g, 'headline={$1}')

const literal = (code: string) => /^"(?:[^"\\]|\\.)*"$/.test(code)
const prop = (name: string, code: string) => (literal(code) && !code.includes('\\') ? ` ${name}=${code}` : ` ${name}={${code}}`)

export function heroElement(target: string, attrs: Record<string, string>, video?: string): string {
  let out = `<${target}`
  // An ordinary hero's accent is words already inside the headline (they are underlined), so the headline is used as it is.
  const headline = attrs.headline?.replace(JOINED, '$1')
  out += prop('headline', headline || '"Welcome"')
  if (attrs.sub) out += prop('sub', attrs.sub)
  // Ordinary heroes give the button as words plus a handler; motion heroes take one object. Motion heroes already have the object.
  if (attrs.cta) out += attrs.cta.startsWith('{') || attrs.cta.includes('label:') ? ` cta={${attrs.cta}}` : ` cta={(${attrs.cta}) ? { label: ${attrs.cta}, onClick: ${attrs.onCta || 'undefined'} } : undefined}`
  if (target !== 'ScrollExpandHero') {
    if (attrs.secondary) out += ` secondary={${attrs.secondary}}`
    else if (attrs.secondaryLabel) out += ` secondary={(${attrs.secondaryLabel}) ? { label: ${attrs.secondaryLabel}, href: ${attrs.secondaryHref || '"#"'} } : undefined}`
  }
  const picture = pictureOf(attrs)
  if (picture && target !== 'AmbientHero') out += prop('image', picture)
  const clip = video ? JSON.stringify(video) : attrs.video
  if (clip && TAKES_VIDEO.has(target)) out += prop('video', clip)
  return out + ' />'
}

/** Takes out the header's see-through setting, which only suits a dark picture behind it. */
const solidHeader = (source: string) => source.replace(/(<Header(?:Bar|Centered|Index)\b[^]*?)\n[ \t]*over(?=[ \t]*\n|[ \t]*\/?>)/, '$1')

export type HeroResult = { ok: true; source: string; names: string[] } | { ok: false; reason: string }

export function replaceHero(source: string, target: GalleryOption['id'], video?: string): HeroResult {
  if (!(HERO_TARGETS as readonly string[]).includes(target)) return { ok: false, reason: 'That design cannot take the place of your first screen.' }
  const current = heroOnPage(source)
  if (!current) return { ok: false, reason: 'Your first screen was written specially, so it cannot be swapped by a button. Ask the chat to use this design.' }
  const element = readElement(source, current)!
  let next = source.slice(0, element.start) + heroElement(target, element.attrs, video) + source.slice(element.end)
  if (!DARK.has(target)) next = solidHeader(next)
  return { ok: true, source: next, names: [current, target] }
}
