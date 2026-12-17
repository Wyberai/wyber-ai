// An action from the list, shown as a tool an assistant can call: its name, a plain description and a JSON schema of what it takes.
// The same shape serves the tool endpoint (MCP) and the page registration (WebMCP), so both say the same thing.
import { ENTRY_LIMITS, NEVER, looksLikeCard } from '../app-connect/entry'
import type { ActionManifest } from './manifest'

type ManifestAction = ActionManifest['actions'][number]
export interface Tool {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  annotations: { readOnlyHint: false; destructiveHint: false; idempotentHint: false; openWorldHint: true }
}

const MAX = ENTRY_LIMITS.valueLength
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[A-Za-z]{2,}$/
const PHONE = /^\+?[\d\s().-]{7,20}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATETIME = /^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):[0-5]\d$/
const NUMBER = /^-?\d+(\.\d+)?$/

function propertyFor(i: ManifestAction['inputs'][number]): Record<string, unknown> {
  const base = { description: i.label && i.label !== i.key ? i.label : undefined }
  switch (i.type) {
    case 'email': return { ...base, type: 'string', format: 'email', maxLength: MAX }
    case 'phone': return { ...base, type: 'string', pattern: PHONE.source, maxLength: 20 }
    case 'number': return { ...base, type: 'string', pattern: NUMBER.source, description: `${i.label} (a number)` }
    case 'date': return { ...base, type: 'string', format: 'date', description: `${i.label} (YYYY-MM-DD)` }
    case 'time': return { ...base, type: 'string', pattern: TIME.source, description: `${i.label} (24-hour HH:MM)` }
    case 'datetime': return { ...base, type: 'string', description: `${i.label} (YYYY-MM-DDTHH:MM)` }
    case 'url': return { ...base, type: 'string', format: 'uri', maxLength: MAX }
    case 'boolean': return { ...base, type: 'boolean' }
    case 'select': return i.options?.length ? { ...base, type: 'string', enum: i.options } : { ...base, type: 'string', maxLength: MAX }
    default: return { ...base, type: 'string', maxLength: MAX }
  }
}

export function toTool(a: ManifestAction): Tool {
  const properties: Record<string, unknown> = {}
  for (const i of a.inputs) properties[i.key] = JSON.parse(JSON.stringify(propertyFor(i)))
  const notes = [a.description, a.inputsComplete ? '' : 'The business may ask for more than is listed here; if a field is missing, ask the person.', 'Only send what the person has told you to send.']
  return {
    name: a.id,
    title: a.title,
    description: notes.filter(Boolean).join(' '),
    inputSchema: { type: 'object', properties, required: a.inputs.filter(i => i.required).map(i => i.key), additionalProperties: !a.inputsComplete },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }
}

/** Only actions that would really reach the owner become tools: offering one that is thrown away would be a lie. */
export const toolsOf = (m: ActionManifest): Tool[] => m.actions.filter(a => a.available).map(toTool)

export type Checked = { ok: true; fields: Record<string, string> } | { ok: false; errors: string[] }

/** Checks what an assistant wants to send against what the action takes, and turns it into the plain text a form would have sent. */
export function checkArguments(a: ManifestAction, args: unknown): Checked {
  const errors: string[] = []
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { ok: false, errors: ['Arguments must be an object.'] }
  const given = args as Record<string, unknown>
  const known = new Map(a.inputs.map(i => [i.key, i]))
  const fields: Record<string, string> = {}

  for (const [key, raw] of Object.entries(given)) {
    const spec = known.get(key)
    if (!spec) {
      if (a.inputsComplete) errors.push(`"${key}" is not something this action takes.`)
      else if (key.length > ENTRY_LIMITS.keyLength || NEVER.test(key) || typeof raw !== 'string') errors.push(`"${key}" cannot be sent.`)
      else fields[key] = clean(raw)
      continue
    }
    if (raw === undefined || raw === null || raw === '') continue
    if (spec.type === 'boolean') {
      if (typeof raw !== 'boolean') { errors.push(`"${key}" must be true or false.`); continue }
      if (raw) fields[key] = 'Yes'
      continue
    }
    if (typeof raw !== 'string') { errors.push(`"${key}" must be text.`); continue }
    const v = clean(raw)
    if (!v) continue
    if (v.length > MAX) { errors.push(`"${key}" is longer than ${MAX} characters.`); continue }
    if (looksLikeCard(v)) { errors.push(`"${key}" looks like a card number. Never send those.`); continue }
    const bad = typeProblem(spec, v)
    if (bad) { errors.push(`"${key}" ${bad}`); continue }
    fields[key] = spec.type === 'select' && spec.options?.length ? (spec.options.find(o => o.toLowerCase() === v.toLowerCase()) ?? v) : v
  }
  for (const i of a.inputs) if (i.required && !fields[i.key]) errors.push(`"${i.key}" is required.`)
  if (Object.keys(fields).length > ENTRY_LIMITS.fields - 1) errors.push(`Too many fields (at most ${ENTRY_LIMITS.fields - 1}).`)
  if (!Object.keys(fields).length && !errors.length) errors.push('Nothing to send.')
  return errors.length ? { ok: false, errors } : { ok: true, fields }
}

const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()

function typeProblem(i: ManifestAction['inputs'][number], v: string): string | null {
  switch (i.type) {
    case 'email': return EMAIL.test(v) ? null : 'must be an email address.'
    case 'phone': return PHONE.test(v) ? null : 'must be a phone number.'
    case 'number': return NUMBER.test(v) ? null : 'must be a number.'
    case 'date': return DATE.test(v) && !Number.isNaN(Date.parse(v)) ? null : 'must be a date as YYYY-MM-DD.'
    case 'time': return TIME.test(v) ? null : 'must be a time as HH:MM (24-hour).'
    case 'datetime': return DATETIME.test(v) ? null : 'must be a date and time as YYYY-MM-DDTHH:MM.'
    case 'url': return /^https?:\/\/[^\s]+$/i.test(v) ? null : 'must be a web address starting with http.'
    case 'select': return !i.options?.length || i.options.some(o => o.toLowerCase() === v.toLowerCase()) ? null : `must be one of: ${i.options.join(', ')}.`
    default: return null
  }
}
