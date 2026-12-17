// Visual-edit application — Session C owns this file.
//
// The LLM-free path for "click an element, change it": the preview bridge
// reports data-wyber-loc="path:line" for the clicked element; these pure
// functions map that back onto the saved source and rewrite it directly.
// Loc-based first, unique-string fallback second, honest failure third (the
// inspector then offers the paid AI-edit lane instead of guessing).

type FileVal = { content?: string; language?: string; path?: string } | string

export type ApplyFailure = 'not-found' | 'ambiguous' | 'unsafe-text' | 'unchanged'

export interface ApplyResult<T> {
  ok: boolean
  files: T
  /** file actually modified (when ok) */
  path?: string
  /** why nothing was changed (when !ok) */
  reason?: ApplyFailure
}

const fileContent = (v: FileVal | undefined): string =>
  v == null ? '' : typeof v === 'string' ? v : (v.content ?? '')

const withContent = (v: FileVal, content: string): FileVal =>
  typeof v === 'string' ? content : { ...v, content }

/** "src/App.tsx:42" → { path, line } (1-indexed). */
export function parseLoc(loc: string | null | undefined): { path: string; line: number } | null {
  if (!loc) return null
  const at = loc.lastIndexOf(':')
  if (at <= 0) return null
  const line = parseInt(loc.slice(at + 1), 10)
  const path = loc.slice(0, at)
  if (!path || !Number.isFinite(line) || line < 1) return null
  return { path, line }
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  let n = 0, i = 0
  while ((i = haystack.indexOf(needle, i)) !== -1) { n++; i += needle.length }
  return n
}

/** Replace exactly one occurrence inside a line window around `line` (1-indexed). */
function replaceInWindow(src: string, line: number, needle: string, replacement: string, windowAfter = 6): string | null {
  const lines = src.split('\n')
  const from = Math.max(0, line - 2)
  const to = Math.min(lines.length, line + windowAfter)
  for (let i = from; i < to; i++) {
    const at = lines[i].indexOf(needle)
    if (at !== -1) {
      lines[i] = lines[i].slice(0, at) + replacement + lines[i].slice(at + needle.length)
      return lines.join('\n')
    }
  }
  return null
}

/**
 * Positions of `needle` in one line where it is a WHOLE text run: the text
 * between two tags ('>Hello<'), a whole string literal ('"Hello"'), or a
 * whole line of JSX text. A match that is only part of a longer sentence is
 * not a run, so "Order" never matches inside "Order now".
 */
function runsInLine(line: string, needle: string): number[] {
  const out: number[] = []
  let i = 0
  while ((i = line.indexOf(needle, i)) !== -1) {
    const before = line.slice(0, i), after = line.slice(i + needle.length)
    const leftOk = before.trim() === '' || /[>"'`}]$/.test(before)
    const rightOk = after.trim() === '' || /^[<"'`{]/.test(after)
    if (leftOk && rightOk) out.push(i)
    i += needle.length
  }
  return out
}

interface RunHit { line: number; at: number }

function runsInSource(src: string, needle: string, from = 0, to = Infinity): RunHit[] {
  const hits: RunHit[] = []
  const lines = src.split('\n')
  for (let i = Math.max(0, from); i < Math.min(lines.length, to); i++) {
    for (const at of runsInLine(lines[i], needle)) hits.push({ line: i, at })
  }
  return hits
}

function replaceHit(src: string, hit: RunHit, needleLen: number, replacement: string): string {
  const lines = src.split('\n')
  lines[hit.line] = lines[hit.line].slice(0, hit.at) + replacement + lines[hit.line].slice(hit.at + needleLen)
  return lines.join('\n')
}

/** The new text must not be able to break the surrounding JSX or string literal. */
function textIsSafe(src: string, hit: RunHit, newText: string): boolean {
  if (/[<>{}\n\r]/.test(newText)) return false
  const lines = src.split('\n')
  const ch = lines[hit.line][hit.at - 1]
  if ((ch === '"' || ch === "'" || ch === '`') && (newText.includes(ch) || newText.includes('\\') || (ch === '`' && newText.includes('$')))) return false
  return true
}

/**
 * Change an element's visible text. Resolution order:
 *   1. loc's file, within a small line window around loc: exactly one whole-run match
 *   2. loc's file anywhere, if oldText is one whole run there
 *   3. any file where oldText is one whole run (loc missing/stale)
 * Never guesses. More than one candidate → 'ambiguous'; none → 'not-found';
 * text that could break the markup → 'unsafe-text'. Files are untouched on failure.
 */
export function applyTextEdit<T extends Record<string, FileVal>>(
  files: T, loc: string | null | undefined, oldText: string, newText: string
): ApplyResult<T> {
  const needle = (oldText ?? '').trim()
  if (!needle || newText == null) return { ok: false, files, reason: 'not-found' }
  if (needle === newText.trim()) return { ok: false, files, reason: 'unchanged' }
  const next = newText.trim()

  const done = (path: string, src: string, hit: RunHit): ApplyResult<T> =>
    textIsSafe(src, hit, next)
      ? { ok: true, files: { ...files, [path]: withContent(files[path], replaceHit(src, hit, needle.length, next)) }, path }
      : { ok: false, files, reason: 'unsafe-text' }

  const parsed = parseLoc(loc)
  if (parsed && files[parsed.path] !== undefined) {
    const src = fileContent(files[parsed.path])
    const near = runsInSource(src, needle, parsed.line - 2, parsed.line + 6)
    if (near.length > 1) return { ok: false, files, reason: 'ambiguous' }
    if (near.length === 1) return done(parsed.path, src, near[0])
    const all = runsInSource(src, needle)
    if (all.length > 1) return { ok: false, files, reason: 'ambiguous' }
    if (all.length === 1) return done(parsed.path, src, all[0])
  }

  // Unique-string fallback across all source files.
  let foundPath: string | null = null
  let foundHit: RunHit | null = null
  for (const [path, val] of Object.entries(files)) {
    if (!/\.(tsx|jsx|ts|js|html)$/.test(path)) continue
    const hits = runsInSource(fileContent(val), needle)
    if (hits.length === 0) continue
    if (hits.length > 1 || foundPath) return { ok: false, files, reason: 'ambiguous' }
    foundPath = path
    foundHit = hits[0]
  }
  if (!foundPath || !foundHit) return { ok: false, files, reason: 'not-found' }
  return done(foundPath, fileContent(files[foundPath]), foundHit)
}

/** What the Select strip knows about the picked node, for the text-edit gate. */
export interface TextEditTarget {
  /** the element's OWN text (inline children included, block children excluded) */
  text: string
  loc: string | null
  /** the picked node is the very element data-wyber-loc points to (not a descendant of it) */
  locIsSelf: boolean
  /** how many nodes on the page carry this loc (a repeated card renders it many times) */
  locCount: number
}

export type TextRefusal = 'no-text' | 'no-loc' | 'not-the-element' | 'repeated'

/** Decide, before touching source, whether Set text may run for this pick. */
export function textEditBlock(t: TextEditTarget): TextRefusal | null {
  if (!t.text.trim()) return 'no-text'
  if (!parseLoc(t.loc)) return 'no-loc'
  if (!t.locIsSelf) return 'not-the-element'
  if (t.locCount > 1) return 'repeated'
  return null
}

/**
 * Swap an element's full className value (the inspector computes the new
 * string locally with the token helpers below). Loc-window first, then
 * unique-in-file, then unique-across-files.
 */
export function applyClassEdit<T extends Record<string, FileVal>>(
  files: T, loc: string | null | undefined, oldClassName: string, newClassName: string
): ApplyResult<T> {
  const oldAttr = `className="${oldClassName}"`
  const newAttr = `className="${newClassName}"`
  if (!oldClassName || oldClassName === newClassName) return { ok: false, files }

  const parsed = parseLoc(loc)
  if (parsed && files[parsed.path] !== undefined) {
    const src = fileContent(files[parsed.path])
    const windowed = replaceInWindow(src, parsed.line, oldAttr, newAttr, 8)
    if (windowed !== null) {
      return { ok: true, files: { ...files, [parsed.path]: withContent(files[parsed.path], windowed) }, path: parsed.path }
    }
    if (countOccurrences(src, oldAttr) === 1) {
      return { ok: true, files: { ...files, [parsed.path]: withContent(files[parsed.path], src.replace(oldAttr, newAttr)) }, path: parsed.path }
    }
  }

  let foundPath: string | null = null
  for (const [path, val] of Object.entries(files)) {
    if (!/\.(tsx|jsx)$/.test(path)) continue
    const n = countOccurrences(fileContent(val), oldAttr)
    if (n === 0) continue
    if (n > 1 || foundPath) return { ok: false, files }
    foundPath = path
  }
  if (!foundPath) return { ok: false, files }
  const src = fileContent(files[foundPath])
  return { ok: true, files: { ...files, [foundPath]: withContent(files[foundPath], src.replace(oldAttr, newAttr)) }, path: foundPath }
}

// ── Token-aware Tailwind class-string helpers ──────────────────────────────

// Ordered scales for the inspector's steppers. Prefix families: the current
// token is whichever scale entry the class list contains.
const SCALES: Record<string, string[]> = {
  'text-size': ['text-xs', 'text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl'],
  p: ['p-0', 'p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6', 'p-8', 'p-10', 'p-12', 'p-16'],
  px: ['px-0', 'px-1', 'px-2', 'px-3', 'px-4', 'px-5', 'px-6', 'px-8', 'px-10', 'px-12'],
  py: ['py-0', 'py-1', 'py-2', 'py-3', 'py-4', 'py-5', 'py-6', 'py-8', 'py-10', 'py-12'],
  gap: ['gap-0', 'gap-1', 'gap-2', 'gap-3', 'gap-4', 'gap-5', 'gap-6', 'gap-8', 'gap-10', 'gap-12'],
  rounded: ['rounded-none', 'rounded-sm', 'rounded', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full'],
}

export type StepFamily = keyof typeof SCALES

// Sensible starting point when the element has no explicit token yet.
const SCALE_DEFAULT_INDEX: Record<string, number> = {
  'text-size': 2, p: 4, px: 4, py: 2, gap: 3, rounded: 3,
}

/**
 * Where a step lands when the element has no token yet but the page told us its real px value:
 * up = the first notch above it, down = the last notch below it. null = already past the end of the scale.
 */
function stepFromValue(family: string, px: number | null | undefined, dir: 1 | -1): number | null {
  if (px == null || !Number.isFinite(px)) return null
  const map = STEP_PX[family]
  if (!map) return null
  const scale = SCALES[family]
  const num = (c: string) => (typeof map[c] === 'number' ? (map[c] as number) : Infinity)
  if (dir === 1) {
    const i = scale.findIndex(c => num(c) > px + 0.01)
    return i === -1 ? -1 : i
  }
  let last = -1
  scale.forEach((c, i) => { if (num(c) < px - 0.01) last = i })
  return last
}

const tokens = (classStr: string) => (classStr ?? '').trim().split(/\s+/).filter(Boolean)

/**
 * Step a size family up/down one notch within its scale. Missing token →
 * starts from the family default. Clamped at scale ends (returns the same
 * string when already at the edge and stepping outward).
 */
export function stepClass(classStr: string, family: StepFamily, dir: 1 | -1, computedPx?: number | null): string {
  const scale = SCALES[family]
  const list = tokens(classStr)
  const idx = list.findIndex(t => scale.includes(t))
  if (idx === -1) {
    // No token yet: step from the notch nearest the element's real value when the page told us, else from the family default.
    const at = stepFromValue(family, computedPx, dir)
    if (at === -1) return classStr // already past the end of the scale in this direction
    const start = at ?? Math.min(scale.length - 1, Math.max(0, SCALE_DEFAULT_INDEX[family] + dir))
    return [...list, scale[start]].join(' ')
  }
  const cur = scale.indexOf(list[idx])
  const next = Math.min(scale.length - 1, Math.max(0, cur + dir))
  list[idx] = scale[next]
  return list.join(' ')
}

// Semantic color tokens (design-system contract) the inspector offers.
export const SEMANTIC_COLOR_TOKENS = [
  'primary', 'primary-foreground', 'secondary', 'secondary-foreground',
  'accent', 'accent-foreground', 'muted', 'muted-foreground',
  'destructive', 'destructive-foreground', 'foreground', 'background',
  'card', 'card-foreground', 'border', 'transparent', 'white', 'black',
] as const

// A `<prop>-<something>` class is a COLOR class when <something> is a
// semantic token, a tailwind palette color (red-500), or an arbitrary value —
// but for text-*, never a size/weight/alignment token.
const TEXT_NON_COLOR = new Set([
  ...SCALES['text-size'],
  'text-left', 'text-center', 'text-right', 'text-justify', 'text-ellipsis', 'text-clip',
  'text-wrap', 'text-nowrap', 'text-balance', 'text-pretty',
])
const TW_PALETTE = /^(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?:\/\d{1,3})?$/

// An arbitrary value `[...]` is a colour only when it is one: a hex value, a colour function, a var() whose name says colour, or an explicit
// `color:` hint. Lengths (clamp, calc, 3px, 1.5rem), `length:` hints, urls and gradients are NOT, so changing a colour never deletes a size,
// a border width or a background image. (Before this, every `text-[clamp(...)]` headline lost its size when a colour chip was clicked.)
const ARBITRARY_COLOR = /^(?:color:.+|#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(.*\)|var\(--[^)]*(?:colou?r|foreground|background|fg|bg|primary|secondary|accent|muted|border|ring|ink|surface|brand)[^)]*\))$/i

function isColorValue(value: string): boolean {
  // An opacity suffix (text-white/80, bg-[#000]/50) does not change what kind of class it is.
  const bare = value.replace(/\/(?:\d{1,3}|\[[^\]]+\])$/, '')
  if ((SEMANTIC_COLOR_TOKENS as readonly string[]).includes(bare) || TW_PALETTE.test(bare)) return true
  const arbitrary = /^\[(.*)\]$/.exec(bare)
  return !!arbitrary && ARBITRARY_COLOR.test(arbitrary[1])
}

/** Is this class a colour class for the property (text, bg or border)? Sizes, alignment and arbitrary lengths are not. */
export function isColorClass(prop: 'text' | 'bg' | 'border', cls: string): boolean {
  if (!cls.startsWith(prop + '-')) return false
  if (prop === 'text' && TEXT_NON_COLOR.has(cls)) return false
  return isColorValue(cls.slice(prop.length + 1))
}

/**
 * Set an element's semantic color for a property ('text' | 'bg' | 'border'),
 * removing any existing color class of that property (but never text sizes,
 * alignment, border widths, etc.).
 */
export function setColorClass(classStr: string, prop: 'text' | 'bg' | 'border', token: string): string {
  const list = tokens(classStr).filter(t => {
    if (!t.startsWith(prop + '-')) return true
    if (prop === 'text' && TEXT_NON_COLOR.has(t)) return true
    if (prop === 'border' && /^border-(?:\d|t\b|b\b|l\b|r\b|x\b|y\b|solid|dashed|dotted|none)/.test(t)) return true
    return !isColorValue(t.slice(prop.length + 1))
  })
  list.push(`${prop}-${token}`)
  return list.join(' ')
}

// ── Stepper read-outs ──────────────────────────────────────────────────────

export const STEP_PX: Record<string, Record<string, number | 'full'>> = {
  'text-size': { 'text-xs': 12, 'text-sm': 14, 'text-base': 16, 'text-lg': 18, 'text-xl': 20, 'text-2xl': 24, 'text-3xl': 30, 'text-4xl': 36, 'text-5xl': 48, 'text-6xl': 60, 'text-7xl': 72 },
  p: Object.fromEntries(SCALES.p.map(c => [c, parseFloat(c.slice(2)) * 4])),
  rounded: { 'rounded-none': 0, 'rounded-sm': 2, rounded: 4, 'rounded-md': 6, 'rounded-lg': 8, 'rounded-xl': 12, 'rounded-2xl': 16, 'rounded-3xl': 24, 'rounded-full': 'full' },
}

export interface StepPreview {
  /** value now, in px (or 'full'), shown between the − and + buttons */
  current: string
  /** value after one step in the asked direction; same as current at the end of the scale */
  next: string
  atEdge: boolean
  /** plain words for a tooltip: "Padding 16 to 24 px" */
  label: string
}

const STEP_NAME: Record<string, string> = { 'text-size': 'Text size', p: 'Padding', rounded: 'Corner radius' }

const fmt = (v: number | 'full' | undefined): string => (v === undefined ? '' : v === 'full' ? 'full' : String(Math.round(v * 10) / 10))

/**
 * What a ± press will do, so the strip can show it. `computedPx` is the
 * element's real value from the page, used as "current" when the class list
 * has no token for this family yet.
 */
export function stepPreview(classStr: string, family: 'text-size' | 'p' | 'rounded', dir: 1 | -1, computedPx?: number | null): StepPreview {
  const scale = SCALES[family]
  const px = STEP_PX[family]
  const next = stepClass(classStr, family, dir, computedPx)
  const nextTok = tokens(next).find(t => scale.includes(t))
  const curTok = tokens(classStr).find(t => scale.includes(t))
  const nextV = nextTok !== undefined ? px[nextTok] : undefined
  const curV = curTok !== undefined ? px[curTok] : computedPx ?? undefined
  const current = fmt(curV)
  const nextS = next === classStr ? current : fmt(nextV)
  const atEdge = next === classStr || (curV !== undefined && curV === nextV)
  const unit = nextV === 'full' ? '' : ' px'
  const name = STEP_NAME[family]
  const label = atEdge
    ? `${name} ${current}${unit}, already the ${dir === 1 ? 'largest' : 'smallest'} step`
    : `${name} ${current || 'now'} to ${nextS}${unit}`
  return { current, next: nextS, atEdge, label }
}
