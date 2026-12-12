// The action list of a published site: what an assistant (or any program) may DO there, in one small JSON file.
// Written at publish from the site's source (extract.ts), served beside the page. It only lists what is real:
//  - an action is "available" only if the owner has switched on somewhere for entries to go; otherwise the form sender is not on the
//    published page and a submission would be thrown away, so it is listed as unavailable with the reason;
//  - limits come from the code that enforces them, so the file cannot promise more than the server allows.
import { FORM_LIMITS } from '../app-connect/handler'
import { ENTRY_LIMITS } from '../app-connect/entry'
import type { ActionKind, ExtractedAction } from './extract'
import { FORMS_ENDPOINT, agentEndpoint } from './constants'

export const ACTION_SCHEMA = 'wyber-actions/1'
export const ACTIONS_FILE = 'agent-actions.json'
export { FORMS_ENDPOINT, agentEndpoint }

export interface ActionManifest {
  schema: typeof ACTION_SCHEMA
  generatedAt: string
  site: { name: string; url: string; description?: string }
  /** The tool address for assistants (MCP over HTTP). Prefer it to `send`: it checks what is sent and says plainly whether it was delivered. */
  agent: { protocol: 'mcp'; endpoint: string; tools: string[] }
  /** Where a submission goes. "not-connected" means nobody would receive it. */
  delivery: { state: 'owner-notified' | 'not-connected'; note: string }
  actions: {
    id: string
    kind: ActionKind
    title: string
    description: string
    available: boolean
    unavailableReason?: string
    /** False when part of the form is built by code: the inputs are a minimum, not the whole list. */
    inputsComplete: boolean
    inputs: { key: string; label: string; type: string; required: boolean; options?: string[] }[]
    send: { method: 'POST'; url: string; contentType: 'application/json'; body: { projectId: string; fields: Record<string, string> } }
  }[]
  limits: { perMinutePerVisitor: number; perDayPerApp: number; fieldsPerEntry: number; keyLength: number; valueLength: number }
  /** Plain statements an assistant should read before acting. */
  rules: string[]
}

const WHAT: Record<ActionKind, string> = {
  booking: 'Ask the business for a booking or appointment. This sends a request; it is not a confirmed booking until the business replies.',
  quote: 'Ask the business for a quote. The business replies with a price; nothing is charged.',
  enquiry: 'Send a message or enquiry to the business. The business replies by the contact details given.',
  subscribe: 'Subscribe to updates from the business.',
  other: 'Send this form to the business.',
}

export function buildActionManifest(input: {
  projectId: string
  name: string
  url: string
  description?: string
  actions: ExtractedAction[]
  /** True when the owner has switched on a place for entries to go (the form sender is on the page). */
  connected: boolean
  now?: Date
}): ActionManifest {
  const { projectId, name, url, description, actions, connected } = input
  return {
    schema: ACTION_SCHEMA,
    generatedAt: (input.now ?? new Date()).toISOString(),
    site: { name, url, ...(description ? { description } : {}) },
    agent: { protocol: 'mcp', endpoint: agentEndpoint(projectId), tools: actions.filter(() => connected).map(a => a.id) },
    delivery: connected
      ? { state: 'owner-notified', note: 'A submission is passed to the business owner. There is no instant answer: the business replies later.' }
      : { state: 'not-connected', note: 'The owner has not chosen where entries go yet, so anything sent now would not reach anyone. Do not send, and tell the person to contact the business another way.' },
    actions: actions.map(a => ({
      id: a.id,
      kind: a.kind,
      title: a.title,
      description: WHAT[a.kind],
      available: connected,
      ...(connected ? {} : { unavailableReason: 'The owner has not connected where entries go.' }),
      inputsComplete: a.complete,
      inputs: a.inputs.map(i => ({ key: i.key, label: i.label, type: i.type, required: i.required, ...(i.options?.length ? { options: i.options } : {}) })),
      send: { method: 'POST', url: FORMS_ENDPOINT, contentType: 'application/json', body: { projectId, fields: Object.fromEntries(a.inputs.map(i => [i.key, i.type === 'select' && i.options?.length ? i.options[0] : '<' + i.type + '>'])) } },
    })),
    limits: { ...FORM_LIMITS, fieldsPerEntry: ENTRY_LIMITS.fields, keyLength: ENTRY_LIMITS.keyLength, valueLength: ENTRY_LIMITS.valueLength },
    rules: [
      'Send only what the person you act for has told you to send. Ask for anything required that you do not have.',
      'Never send passwords, card or bank details, identity numbers or one-time codes. They are removed and must not be requested.',
      'A successful reply means the entry was accepted, not that the business has seen or agreed to it.',
      'Do not repeat an entry that was accepted, and keep to the limits.',
    ],
  }
}

/** The file as stored: stable, readable, and never larger than a small page. */
export const serializeManifest = (m: ActionManifest) => JSON.stringify(m, null, 2) + '\n'
