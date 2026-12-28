// Finds the things a visitor can DO on a generated site, by reading its source files: the forms.
//
// Why from the source and not from the page: a generated app is drawn by script, so the published page has no forms in it until it runs.
// The source does. The keys named here are worked out the same way the form sender does it at publish (lib/app-connect/snippet.ts:
// name, else aria-label, else the label, else the placeholder, else the id, else the type), so what an agent is told to send is
// exactly what the sender would have collected from a person.
//
// What it will not do: invent. A field built by code (a list mapped into inputs, a name taken from a variable) cannot be read, so the
// action is kept but marked incomplete. Sign-in, card and password forms are never listed (the sender ignores them too).
import { NEVER } from '../app-connect/entry'

export type ActionKind = 'booking' | 'quote' | 'enquiry' | 'subscribe' | 'other'
export type InputType = 'text' | 'email' | 'phone' | 'number' | 'date' | 'time' | 'datetime' | 'url' | 'select' | 'multiline' | 'boolean'

export interface ActionInput {
  /** The exact key to send. */
  key: string
  label: string
  type: InputType
  required: boolean
  options?: string[]
}

export interface ExtractedAction {
  id: string
  kind: ActionKind
  title: string
  inputs: ActionInput[]
  /** False when part of the form is built by code and could not be read. An agent should treat the field list as a minimum. */
  complete: boolean
  /** The file it was found in. */
  source: string
}

type Attrs = Record<string, string | true | undefined>
interface Tag { name: string; attrs: Attrs; dynamic: boolean; start: number; end: number; selfClosing: boolean }

/** The attributes that decide which key a control sends and whether it is needed. Anything else being computed does not matter. */
const MATTERS = /^(name|type|id|aria-label|aria-required|placeholder|required|htmlFor|for|autoComplete|autocomplete)$/
const READABLE = /\.(tsx|jsx|html|js)$/i

/** Reads one tag starting at `<`, stepping over quotes and {braces} so an arrow function in an attribute does not end it early. */
function readTag(src: string, from: number): Tag | null {
  const m = /^<([A-Za-z][\w.-]*)/.exec(src.slice(from, from + 40))
  if (!m) return null
  let i = from + m[0].length
  let depth = 0
  let quote = ''
  for (; i < src.length; i++) {
    const c = src[i]
    if (quote) { if (c === quote && src[i - 1] !== '\\') quote = ''; continue }
    if (depth === 0 && (c === '"' || c === "'")) { quote = c; continue }
    if (c === '{') { depth++; continue }
    if (c === '}') { depth--; continue }
    if (depth > 0 && (c === '"' || c === "'" || c === '`')) { quote = c; continue }
    if (depth === 0 && c === '>') break
  }
  if (i >= src.length) return null
  const raw = src.slice(from + m[0].length, i)
  const selfClosing = raw.trimEnd().endsWith('/')
  const { attrs, dynamic } = parseAttrs(raw.replace(/\/\s*$/, ''))
  return { name: m[1].toLowerCase(), attrs, dynamic, start: from, end: i + 1, selfClosing }
}

function parseAttrs(raw: string): { attrs: Attrs; dynamic: boolean } {
  const attrs: Attrs = {}
  let dynamic = false
  let i = 0
  while (i < raw.length) {
    const nm = /^\s*([A-Za-z_:][\w:.-]*)/.exec(raw.slice(i))
    if (!nm) { if (/^\s*\{/.test(raw.slice(i))) { dynamic = true; i = skipBraces(raw, raw.indexOf('{', i)) ; continue } i++; continue }
    i += nm[0].length
    const name = nm[1]
    if (raw[i] !== '=') { attrs[name] = true; continue }
    i++
    const c = raw[i]
    if (c === '"' || c === "'") {
      const end = raw.indexOf(c, i + 1)
      attrs[name] = raw.slice(i + 1, end < 0 ? raw.length : end)
      i = end < 0 ? raw.length : end + 1
    } else if (c === '{') {
      const end = skipBraces(raw, i)
      const inner = raw.slice(i + 1, end - 1).trim()
      const lit = /^(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)$/.exec(inner)
      if (lit) attrs[name] = lit[1] ?? lit[2] ?? lit[3] ?? ''
      else if (inner === 'true') attrs[name] = true
      else if (!MATTERS.test(name)) { /* does not change what is sent */ }
      else { dynamic = true }
      i = end
    } else { const w = /^[^\s>]+/.exec(raw.slice(i)); i += w ? w[0].length : 1 }
  }
  return { attrs, dynamic }
}

function skipBraces(s: string, from: number): number {
  let depth = 0
  let quote = ''
  let i = from
  for (; i < s.length; i++) {
    const c = s[i]
    if (quote) { if (c === quote && s[i - 1] !== '\\') quote = ''; continue }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue }
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return i + 1 }
  }
  return s.length
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
/** The words in a piece of markup: tags and {expressions} removed. */
const words = (s: string) => decode(s.replace(/\{[^}]*\}/g, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const str = (v: string | true | undefined) => (typeof v === 'string' ? v : '')

interface Control { tag: Tag; pos: number }

function mapType(t: Tag): InputType | null {
  if (t.name === 'textarea') return 'multiline'
  if (t.name === 'select') return 'select'
  const type = (str(t.attrs.type) || 'text').toLowerCase()
  switch (type) {
    case 'email': return 'email'
    case 'tel': return 'phone'
    case 'number': case 'range': return 'number'
    case 'date': case 'month': case 'week': return 'date'
    case 'time': return 'time'
    case 'datetime-local': return 'datetime'
    case 'url': return 'url'
    case 'checkbox': return 'boolean'
    case 'radio': return 'select'
    case 'text': case 'search': return 'text'
    default: return null // hidden, file, password, submit, button, reset, color, image
  }
}

function inferKind(title: string, inputs: ActionInput[], button: string): ActionKind {
  const text = `${title} ${button} ${inputs.map(i => i.key).join(' ')}`.toLowerCase()
  if (inputs.some(i => i.type === 'date' || i.type === 'time' || i.type === 'datetime') || /\b(book|appointment|reserv|schedule|slot|visit)\w*/.test(text)) return 'booking'
  if (/\b(quote|estimate|pricing request|get a price)\b/.test(text)) return 'quote'
  const only = inputs.filter(i => i.type !== 'boolean')
  if ((only.length <= 2 && only.some(i => i.type === 'email')) && /\b(subscribe|newsletter|waitlist|notify|join|sign ?me ?up|sign ?up|updates|reminders)\b/.test(text + ' subscribe')) return only.some(i => i.type === 'multiline') ? 'enquiry' : 'subscribe'
  if (/\b(contact|enquir|inquir|message|get in touch|call ?back|call me|question|support|feedback)\w*/.test(text) || inputs.some(i => i.type === 'multiline' || i.type === 'email' || i.type === 'phone')) return 'enquiry'
  return 'other'
}

const DEFAULT_TITLE: Record<ActionKind, string> = { booking: 'Request a booking', quote: 'Ask for a quote', enquiry: 'Send an enquiry', subscribe: 'Subscribe for updates', other: 'Send a form' }

function slug(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'form' }

/** Everything a visitor can send on this site, found in its source. Order is the order they appear in. */
export function extractActions(files: Record<string, { content?: string } | string | null | undefined>): ExtractedAction[] {
  const found: ExtractedAction[] = []
  const seen = new Set<string>()
  const used = new Map<string, number>()
  for (const [path, file] of Object.entries(files ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!READABLE.test(path) || /node_modules|\.test\.|\.spec\./.test(path)) continue
    const src = typeof file === 'string' ? file : file?.content
    if (!src || src.length > 400_000) continue
    let at = 0
    for (;;) {
      const i = src.indexOf('<form', at)
      if (i < 0) break
      const open = readTag(src, i)
      at = i + 5
      if (!open || open.name !== 'form') continue
      const closeAt = src.indexOf('</form>', open.end)
      const body = src.slice(open.end, closeAt < 0 ? Math.min(src.length, open.end + 12_000) : closeAt)
      at = open.end + body.length
      const action = readForm(path, src, open, body, i)
      if (!action) continue
      const sig = `${action.title}|${action.inputs.map(x => x.key).join(',')}`
      if (seen.has(sig)) continue
      seen.add(sig)
      const base = slug(action.title)
      const n = (used.get(base) ?? 0) + 1
      used.set(base, n)
      action.id = n === 1 ? base : `${base}-${n}`
      found.push(action)
    }
  }
  return found
}

function readForm(path: string, src: string, open: Tag, body: string, formAt: number): ExtractedAction | null {
  // Labels first: a wrapping label names the control inside it; otherwise htmlFor points at an id.
  const labels: { start: number; end: number; text: string; forId: string }[] = []
  for (let p = body.indexOf('<label'); p >= 0; p = body.indexOf('<label', p + 6)) {
    const t = readTag(body, p)
    if (!t || t.name !== 'label') continue
    const end = body.indexOf('</label>', t.end)
    const inner = body.slice(t.end, end < 0 ? body.length : end)
    const own = inner.replace(/<(input|select|textarea)\b[\s\S]*?(\/>|<\/select>|<\/textarea>|>)/gi, ' ')
    labels.push({ start: p, end: end < 0 ? body.length : end, text: words(own), forId: str(t.attrs.htmlFor) || str(t.attrs.for) })
  }

  const controls: Control[] = []
  let sawPassword = false
  let dynamic = false
  let button = ''
  let heading = ''
  for (let p = body.indexOf('<'); p >= 0; p = body.indexOf('<', p + 1)) {
    const t = readTag(body, p)
    if (!t) continue
    if (t.name === 'input' || t.name === 'select' || t.name === 'textarea') {
      const type = str(t.attrs.type).toLowerCase()
      if (type === 'password' || /^cc-/.test(str(t.attrs.autoComplete) || str(t.attrs.autocomplete))) sawPassword = true
      controls.push({ tag: t, pos: p })
      if (t.dynamic) dynamic = true
    } else if (t.name === 'button' && !button) {
      const type = str(t.attrs.type).toLowerCase()
      if (type !== 'button' && type !== 'reset') { const e = body.indexOf('</button>', t.end); button = words(body.slice(t.end, e < 0 ? t.end + 120 : e)) }
    } else if (/^h[1-4]$|^legend$/.test(t.name) && !heading) {
      const e = body.indexOf('</' + t.name, t.end)
      heading = words(body.slice(t.end, e < 0 ? t.end + 120 : e))
    }
  }
  if (sawPassword || !controls.length) return null
  if (/\.map\(/.test(body) && /<(input|select|textarea)\b/.test(body.slice(body.search(/\.map\(/)))) dynamic = true

  const inputs: ActionInput[] = []
  const radios = new Map<string, ActionInput>()
  for (const { tag, pos } of controls) {
    const type = mapType(tag)
    if (!type) continue
    const idAttr = str(tag.attrs.id)
    const wrap = labels.find(l => pos > l.start && pos < l.end)
    const byFor = idAttr ? labels.find(l => l.forId === idAttr) : undefined
    const label = words(str(tag.attrs['aria-label'])) || (wrap ?? byFor)?.text || ''
    const name = str(tag.attrs.name)
    const key = (name || str(tag.attrs['aria-label']) || label || str(tag.attrs.placeholder) || idAttr || (tag.name === 'input' ? (str(tag.attrs.type) || 'text') : tag.name)).trim().slice(0, 40)
    if (!key || key === 'company_website' || NEVER.test(key)) continue
    const required = tag.attrs.required === true || str(tag.attrs.required) === 'true' || tag.attrs['aria-required'] === true || str(tag.attrs['aria-required']) === 'true'
    if (tag.name === 'input' && str(tag.attrs.type).toLowerCase() === 'radio') {
      const opt = str(tag.attrs.value) || label
      const have = radios.get(key)
      if (have) { if (opt && !have.options!.includes(opt)) have.options!.push(opt); have.required ||= required; continue }
      const r: ActionInput = { key, label: label || key, type: 'select', required, options: opt ? [opt] : [] }
      radios.set(key, r)
      inputs.push(r)
      continue
    }
    // A plain text box that is plainly an email or a phone number is told as such, so an agent does not send a name into it.
    const said = `${key} ${label} ${str(tag.attrs.placeholder)}`
    const refined: InputType = type !== 'text' ? type : /e-?mail/i.test(said) ? 'email' : /\b(phone|mobile|whats ?app|tel(ephone)?|contact (no|number))\b/i.test(said) ? 'phone' : type
    const inp: ActionInput = { key, label: label || str(tag.attrs.placeholder) || key, type: refined, required }
    if (tag.name === 'select') {
      const end = body.indexOf('</select>', pos)
      const inner = body.slice(pos, end < 0 ? pos : end)
      const opts: string[] = []
      for (const m of inner.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)) {
        const v = /value=(?:"([^"]*)"|'([^']*)')/.exec(m[1]); const text = words(m[2]); const val = v ? (v[1] ?? v[2]) : text
        if (val && !/^(select|choose|pick)\b/i.test(text) && !/^(select|choose|pick)\b/i.test(val)) opts.push(text || val)
      }
      if (/\{[^}]*\.map\(/.test(inner)) dynamic = true
      inp.options = opts
    }
    if (inputs.some(x => x.key === key)) continue
    inputs.push(inp)
  }
  if (!inputs.length) return null

  // A lone search box is not something to send to a business.
  const real = inputs.filter(i => i.type !== 'boolean')
  if (real.length === 1 && (real[0].type === 'text') && /^(search|q|query|find|filter)\b/i.test(real[0].key + ' ' + real[0].label)) return null

  const before = src.slice(Math.max(0, formAt - 700), formAt)
  const near = [...before.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(m => words(m[1])).filter(Boolean).pop() ?? ''
  const ariaTitle = words(str(open.attrs['aria-label']))
  // Often the title is given to the component around the form (formTitle="Get a price"), not written inside it.
  const prop = [...src.slice(Math.max(0, formAt - 400), formAt).matchAll(/\b[A-Za-z]*[Tt]itle=(?:"([^"]{3,60})"|'([^']{3,60})')/g)].map(m => m[1] ?? m[2]).pop() ?? ''
  const title = (ariaTitle || heading || near || prop || '').slice(0, 80)
  const kind = inferKind(`${ariaTitle} ${heading} ${near} ${prop}`, inputs, button)
  return {
    id: '',
    kind,
    title: title && title.length >= 3 ? title : DEFAULT_TITLE[kind],
    inputs,
    complete: !dynamic,
    source: path,
  }
}
