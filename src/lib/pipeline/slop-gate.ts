// The anti-slop gate. Stage 4 of the build algorithm: after the words are written and before any code is rendered, every visible string is read
// for the habits that make a page read as machine-written (stock marketing phrases, invented proof, placeholder people, em dashes, "it is not
// X, it is Y", exclamation marks). Cheap tells are fixed in code. Anything else is sent back ONCE, only the failing strings, with the reason, and
// the rewrite is kept only if it is clean and about the same length. What still fails is reported, never hidden, and lowers the build score.
//
// SLOP_GATE=on (default off). Deterministic apart from the single rewrite call.

import { CLICHES, FAKE_PROOF, PLACEHOLDERS } from '../slop-scan'
import { askForJson } from '../build-spec/ask'
import type { ModelCall, ModelReply } from '../build-spec/types'

export const slopGateEnabled = (): boolean => process.env.SLOP_GATE === 'on'

export interface Tell { id: string; reason: string }

const CLICHE_RE = new RegExp(`\\b(?:${CLICHES.join('|')})`, 'i')
const PLACEHOLDER_RE = new RegExp(`\\b(?:${PLACEHOLDERS.join('|')})\\b`, 'i')
const IS = "(?:it(?:['’]s| is)|this is|we(?:['’]re| are)|that(?:['’]s| is))"
const NOT_X_ITS_Y = new RegExp(String.raw`\b${IS} not (?:just |only |about )?[^.!?]{2,60}[,;:]?\s+${IS}\b|\bnot (?:just|only) [^.!?]{2,50}, but\b`, 'i')
const FILLER_PHRASES = /\b(?:in today['’]s (?:fast|digital|modern)|passionate about|we pride ourselves|look no further|second to none|at the end of the day|take it to the next level|whether you['’]re a)\b/i

/** What is wrong with one string, or an empty list. */
export function tellsIn(text: string): Tell[] {
  const t: Tell[] = []
  if (/[—–]/.test(text)) t.push({ id: 'dash', reason: 'uses a long dash; use a comma, a full stop or two sentences' })
  if (/!/.test(text)) t.push({ id: 'bang', reason: 'uses an exclamation mark' })
  const c = CLICHE_RE.exec(text); if (c) t.push({ id: 'cliche', reason: `stock marketing phrase "${c[0]}"` })
  const f = FILLER_PHRASES.exec(text); if (f) t.push({ id: 'filler', reason: `filler phrase "${f[0]}"` })
  const p = PLACEHOLDER_RE.exec(text); if (p) t.push({ id: 'placeholder', reason: `placeholder wording "${p[0]}"` })
  for (const re of FAKE_PROOF) { const m = re.exec(text); if (m) { t.push({ id: 'proof', reason: `a claim that looks like proof ("${m[0]}") that the owner did not give` }); break } }
  if (NOT_X_ITS_Y.test(text)) t.push({ id: 'contrast', reason: 'the "it is not X, it is Y" device; say what it is directly' })
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)) t.push({ id: 'emoji', reason: 'an emoji used as decoration' })
  return t
}

/** Safe fixes that cannot change the meaning. */
export function fixCheap(text: string): string {
  return text
    .replace(/\s+[—–]\s+/g, ', ')
    .replace(/[—–]/g, ', ')
    .replace(/!+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
}

export type Path = Array<string | number>
export interface Slot { path: Path; text: string }

const SKIP_KEYS = new Set(['imageBrief', 'imageAlt', 'nav', 'id', 'slug', 'href', 'icon', 'url', 'phone', 'email'])

/** Every visible string in a copy or model object, with where it lives. Strings that are not prose (ids, addresses) are left out. */
export function slotsOf(root: unknown, allow?: (p: Path) => boolean): Slot[] {
  const out: Slot[] = []
  const walk = (n: unknown, p: Path) => {
    if (typeof n === 'string') { if (n.trim().length >= 12 && /[a-z]/i.test(n) && !/^https?:\/\//.test(n) && (!allow || allow(p))) out.push({ path: p, text: n }); return }
    if (Array.isArray(n)) { n.forEach((v, i) => walk(v, [...p, i])); return }
    if (n && typeof n === 'object') for (const [k, v] of Object.entries(n as Record<string, unknown>)) if (!SKIP_KEYS.has(k)) walk(v, [...p, k])
  }
  walk(root, [])
  return out
}

function setAt(root: unknown, path: Path, value: string): void {
  let cur = root as Record<string | number, unknown>
  for (let i = 0; i < path.length - 1; i++) cur = cur[path[i]] as Record<string | number, unknown>
  cur[path[path.length - 1]] = value
}

export interface GateReport { checked: number; fixedCheap: number; rewritten: number; remaining: Array<{ path: string; reason: string; text: string }>; notes: string[] }

const keyOf = (p: Path) => p.join('.')

/**
 * Runs the gate over a copy or model object. Returns a cleaned deep copy and a report. Never throws: a failed rewrite leaves the cheap fixes in
 * place and reports what remains.
 */
export async function slopGate<T>(root: T, o: { call?: ModelCall; brief: string; onUsage?: (r: ModelReply) => void; allow?: (p: Path) => boolean }): Promise<{ value: T; report: GateReport }> {
  const value = JSON.parse(JSON.stringify(root)) as T
  const slots = slotsOf(value, o.allow)
  const report: GateReport = { checked: slots.length, fixedCheap: 0, rewritten: 0, remaining: [], notes: [] }
  // 1. Cheap fixes
  for (const s of slots) {
    if (tellsIn(s.text).length === 0) continue
    const fixed = fixCheap(s.text)
    if (fixed !== s.text) { setAt(value, s.path, fixed); s.text = fixed; report.fixedCheap++ }
  }
  // 2. What still fails goes back once
  const failing = slots.map(s => ({ s, tells: tellsIn(s.text) })).filter(x => x.tells.length)
  if (failing.length && o.call) {
    const items = failing.slice(0, 24).map(x => ({ id: keyOf(x.s.path), text: x.s.text, problems: x.tells.map(t => t.reason) }))
    const asked = await askForJson<{ rewrites: Record<string, string> }>({
      call: o.call, attempts: 1, timeoutMs: 45_000, onUsage: o.onUsage,
      system: [
        'You edit website and app text so it reads like a person who runs the business wrote it. You rewrite ONLY the strings you are given.',
        'Keep the meaning, the facts and roughly the same length. Do not add claims, numbers, names, awards or reviews. No long dashes, no exclamation marks, no stock marketing phrases, no "it is not X, it is Y".',
        'Reply with one JSON object: {"rewrites": {"<id>": "<new text>"}} with an entry for every id given.',
      ].join('\n'),
      user: `The business: ${o.brief.slice(0, 600)}\n\nStrings to fix:\n${JSON.stringify(items, null, 1)}`,
      validate: v => {
        const r = (v as { rewrites?: Record<string, unknown> } | null)?.rewrites
        return r && typeof r === 'object' ? [] : ['reply must be {"rewrites": {...}}']
      },
    })
    if (asked.ok) {
      for (const x of failing.slice(0, 24)) {
        const next = asked.value.rewrites[keyOf(x.s.path)]
        if (typeof next !== 'string') continue
        const ratio = next.length / Math.max(1, x.s.text.length)
        // Kept only when it is clean and about the same size.
        if (tellsIn(next).length === 0 && ratio > 0.5 && ratio < 1.6) { setAt(value, x.s.path, next); x.s.text = next; report.rewritten++ }
      }
    } else report.notes.push('anti-slop: the rewrite could not be used')
  }
  for (const s of slots) { const t = tellsIn(s.text); if (t.length) report.remaining.push({ path: keyOf(s.path), reason: t.map(x => x.reason).join('; '), text: s.text.slice(0, 120) }) }
  report.notes.push(`anti-slop: ${report.checked} strings read, ${report.fixedCheap} fixed in code, ${report.rewritten} rewritten, ${report.remaining.length} still flagged`)
  return { value, report }
}

/** The same safe fixes for a page written free-form: only words sitting alone inside one tag are touched, never code. */
export function cleanMarkup(source: string): string {
  return source.replace(/(<([A-Za-z][A-Za-z0-9.]*)(?:\s[^<>{}]*)?>)([^<>{}]*[\u2013\u2014!][^<>{}]*)(<\/\2>)/g, (_all, open: string, _tag: string, words: string, close: string) => open + fixCheap(words) + close)
}
