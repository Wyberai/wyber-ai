// "Now build me the mobile app for this." The second app is given an APP BRIEF read from the first: what it is for, what was asked, the records it
// keeps, its screens, its colours, what it sells and the owner's own notes. It is kept as the new project's notes, which the builder reads on every
// change, and the person can edit it. Read from the files, with no AI, so nothing is invented. Keys and passwords are taken out.
import { redactText } from './redact-secrets'
import { readSchema } from './dev-actions/data-ready'
import { readConfig } from './app-functions/config'

export type CompanionKind = 'mobile' | 'app' | 'website'
export const KIND_WORDS: Record<CompanionKind, string> = { mobile: 'mobile app', app: 'web app', website: 'website' }

export interface SourceProject { name: string | null; project_type: string | null; initial_prompt?: string | null; knowledge?: string | null; memory_summary?: string | null; files: Record<string, { content?: string } | string> | null }

export const MAX_BRIEF = 6000
const text = (v: { content?: string } | string | undefined) => (typeof v === 'string' ? v : v?.content ?? '')
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n).trimEnd() + ' …' : s)
const unique = (list: string[], n: number) => [...new Set(list.map(x => x.trim()).filter(Boolean))].slice(0, n)

interface SpecEntity { label: string; fields: string[] }

/** Apps made by the builder's own generator describe their records in src/build-spec.json: the surest source there is. */
export function specEntities(files: NonNullable<SourceProject['files']>): SpecEntity[] {
  let root: unknown
  try { root = JSON.parse(text(files['src/build-spec.json']) || 'null') } catch { return [] }
  const find = (v: unknown, depth: number): unknown[] | null => {
    if (!v || typeof v !== 'object' || depth > 4) return null
    const own = (v as { entities?: unknown }).entities
    if (Array.isArray(own)) return own
    for (const child of Object.values(v)) { const hit = find(child, depth + 1); if (hit) return hit }
    return null
  }
  return (find(root, 0) ?? []).flatMap(e => {
    const x = e as { label?: unknown; fields?: unknown }
    const fields = Array.isArray(x.fields) ? x.fields.map(f => String((f as { label?: unknown; id?: unknown }).label ?? (f as { id?: unknown }).id ?? '')).filter(Boolean) : []
    return typeof x.label === 'string' && fields.length ? [{ label: x.label, fields }] : []
  }).slice(0, 20)
}

/** Column names for each table. The line-by-line reader used elsewhere misses several columns written on one line, so they are split here. */
function tableColumns(sql: string, table: string): string[] {
  const start = new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:public\\.)?"?${table}"?\\s*\\(`, 'i').exec(sql)
  if (!start) return []
  let depth = 1, i = start.index + start[0].length, part = ''
  const parts: string[] = []
  for (; i < sql.length && depth; i++) {
    const c = sql[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    if (c === ',' && depth === 1) { parts.push(part); part = '' } else if (depth) part += c
  }
  parts.push(part)
  return unique(parts.map(p => /^\s*(?:--[^\n]*\n\s*)*"?([a-z_]\w*)"?/i.exec(p)?.[1] ?? '').filter(n => !/^(primary|foreign|unique|check|constraint|exclude)$/i.test(n)), 14)
}

/** The records the app keeps: the builder's own model, else database tables, else the shapes declared in its code. */
export function records(files: NonNullable<SourceProject['files']>): string[] {
  const spec = specEntities(files)
  if (spec.length) return spec.map(e => `${e.label}: ${e.fields.slice(0, 14).join(', ')}`)
  const sql = Object.entries(files).filter(([p]) => /\.sql$/i.test(p)).map(([p, v]) => [p, text(v)] as [string, string])
  const tables = readSchema(sql)
  if (tables.length) {
    const all = sql.map(([, t]) => t).join('\n')
    return tables.slice(0, 20).map(t => { const cols = tableColumns(all, t.name); return cols.length ? `${t.name}: ${cols.join(', ')}` : t.name })
  }
  const out: string[] = []
  for (const [path, v] of Object.entries(files)) {
    if (!/\.tsx?$/.test(path) || /(^|\/)(ui|wyber[\w-]*|integrations)\//.test(path)) continue
    for (const m of text(v).matchAll(/(?:interface|type)\s+([A-Z]\w*)(?:\s*=)?\s*\{([^{}]{3,900})\}/g)) {
      if (/(Props|State|Context|Config|Options)$/.test(m[1])) continue
      const fields = unique([...m[2].matchAll(/(?:^|[;\n,])\s*(\w+)\??\s*:/g)].map(f => f[1]), 14)
      if (fields.length >= 2) out.push(`${m[1]}: ${fields.join(', ')}`)
    }
  }
  return unique(out, 20)
}

export function screens(files: NonNullable<SourceProject['files']>): string[] {
  const spec = specEntities(files)
  if (spec.length) return unique(['Home', ...spec.map(e => e.label)], 20)
  const pages = Object.keys(files).map(p => /(?:^|\/)(?:pages|screens)\/(\w+)\.[jt]sx?$/.exec(p)?.[1] ?? /(?:^|\/)(\w+?)(?:Page|Screen)\.[jt]sx?$/.exec(p)?.[1] ?? '')
  const nav = Object.entries(files).filter(([p]) => /\.[jt]sx?$/.test(p)).flatMap(([, v]) => [...text(v).matchAll(/\{[^{}]*\bid\s*:\s*['"][\w-]+['"][^{}]*\blabel\s*:\s*['"]([^'"]{2,30})['"][^{}]*\}/g)].map(m => m[1]))
  return unique([...nav, ...pages.map(p => p.replace(/([a-z])([A-Z])/g, '$1 $2'))], 20)
}

export function colours(files: NonNullable<SourceProject['files']>): string[] {
  const css = Object.entries(files).filter(([p]) => /\.css$/.test(p)).map(([, v]) => text(v)).join('\n')
  const out: string[] = []
  for (const name of ['primary', 'accent', 'background', 'foreground', 'secondary']) {
    const v = new RegExp(`--(?:color-)?${name}\\s*:\\s*([^;}{]{3,40})`).exec(css)?.[1]
    if (v) out.push(`${name}: ${v.trim()}`)
  }
  return out
}

export function appBrief(p: SourceProject): string {
  const files = p.files ?? {}
  const kind = p.project_type === 'mobile' ? 'mobile app' : p.project_type === 'website' ? 'website' : 'web app'
  const pay = readConfig(files)
  const section = (title: string, lines: string[]) => (lines.length ? [`## ${title}`, ...lines, ''] : [])
  const body = [
    `# App brief: ${p.name || 'the existing app'}`,
    `This project belongs with an existing ${kind} called "${p.name || 'unnamed'}". Keep the same business, words, records and look. Do not invent features it does not have.`,
    '',
    ...section('What was first asked for', p.initial_prompt?.trim() ? [clip(p.initial_prompt.trim(), 1200)] : []),
    ...section('Decisions so far', p.memory_summary?.trim() ? [clip(p.memory_summary.trim(), 1200)] : []),
    ...section("The owner's notes", p.knowledge?.trim() ? [clip(p.knowledge.trim(), 1200)] : []),
    ...section('Records it keeps (use the same names and fields)', records(files).map(r => `- ${r}`)),
    ...section('Screens it has', screens(files).map(s => `- ${s}`)),
    ...section('Colours', colours(files).map(c => `- ${c}`)),
    ...section('What it sells', pay.ok ? Object.values(pay.checkout.items).map(i => `- ${i.name}: ${(i.amount / 100).toFixed(2)} ${pay.checkout.currency}${i.billing ? ` every ${i.billing}` : ''}`) : []),
  ].join('\n')
  return clip(redactText(body), MAX_BRIEF)
}

export function companionPrompt(name: string, kind: CompanionKind, sharesDatabase: boolean): string {
  const shape = kind === 'mobile'
    ? 'Design it for a phone: the few jobs people do on the move come first.'
    : kind === 'website' ? 'It is the public website: explain the business and give people a way to get in touch or order.' : 'It is the web app for doing the same work on a larger screen.'
  return `Build the ${KIND_WORDS[kind]} for ${name}. Follow the app brief in the project notes. ${shape}${sharesDatabase ? ' It uses the same database as the existing app: read and write the same tables and keep sign-in the same.' : ''}`
}

/** The person's own project that a new request is talking about by name, if exactly one is. */
export function mentionedProject<T extends { id: string; name: string | null }>(prompt: string, projects: T[]): T | null {
  const said = ` ${prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `
  if (!/\b(app|website|site|version|same|for)\b/.test(said)) return null
  const hits = projects.filter(p => {
    const n = (p.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    // A short or ordinary name ("app", "shop") would match anything.
    return n.length >= 6 && !/^(new project|my app|test app|untitled)/.test(n) && said.includes(` ${n} `)
  })
  return hits.length === 1 ? hits[0] : null
}
