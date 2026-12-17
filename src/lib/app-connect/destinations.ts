// Where a published app's form entries can go once the owner has signed in. The owner fixes the destination here on
// the server; a visitor only ever supplies the words they typed.
import type { Entry } from './entry'

export type DestinationId = 'hubspot' | 'googlesheets' | 'slack' | 'gmail'
export interface Settings { sheetId?: string; channel?: string }
export interface Job { action: string; arguments: Record<string, unknown> }

export interface Destination {
  id: DestinationId
  name: string
  does: string
  /** The one thing the owner has to tell us, if any. */
  ask?: { setting: keyof Settings; label: string; placeholder: string; read: (typed: string) => string | null }
  job: (entry: Entry, settings: Settings, owner: { email: string; app: string }) => Job | null
}

const sheetId = (typed: string) => typed.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/)?.[1] ?? (/^[A-Za-z0-9_-]{20,80}$/.test(typed.trim()) ? typed.trim() : null)
const channel = (typed: string) => { const c = typed.trim().replace(/^#/, ''); return /^([a-z0-9._-]{1,80}|[CG][A-Z0-9]{6,20})$/.test(c) ? c : null }
// Slack reads <...> as mentions and links, so a visitor must not be able to write one.
const plain = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const lines = (entry: Entry) => Object.entries(entry.fields).map(([k, v]) => `${k}: ${v}`).join('\n')

export const DESTINATIONS: Destination[] = [
  {
    id: 'hubspot', name: 'HubSpot', does: 'Each entry becomes a contact',
    job: e => {
      if (!e.email && !e.phone) return null // HubSpot has nothing to file a contact under
      const [firstname, ...rest] = (e.name ?? '').split(/\s+/)
      return { action: 'HUBSPOT_CREATE_CONTACT', arguments: { ...(e.email ? { email: e.email } : {}), ...(e.phone ? { phone: e.phone } : {}), ...(firstname ? { firstname } : {}), ...(rest.length ? { lastname: rest.join(' ') } : {}) } }
    },
  },
  {
    id: 'googlesheets', name: 'Google Sheets', does: 'Each entry becomes a new row',
    ask: { setting: 'sheetId', label: 'Link to your sheet', placeholder: 'https://docs.google.com/spreadsheets/d/…', read: sheetId },
    // RAW: text a visitor types is stored as text, never run as a formula.
    job: (e, s) => (s.sheetId ? { action: 'GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND', arguments: { spreadsheetId: s.sheetId, range: 'A1', valueInputOption: 'RAW', values: [[new Date().toISOString(), e.name ?? '', e.email ?? '', e.phone ?? '', e.message ?? '', lines(e)]] } } : null),
  },
  {
    id: 'slack', name: 'Slack', does: 'Each entry is posted to your channel',
    ask: { setting: 'channel', label: 'Channel name', placeholder: 'enquiries', read: channel },
    job: (e, s, o) => (s.channel ? { action: 'SLACK_CHAT_POST_MESSAGE', arguments: { channel: s.channel, text: plain(`New entry from ${o.app}\n${lines(e)}`), mrkdwn: false } } : null),
  },
  {
    id: 'gmail', name: 'Gmail', does: 'Each entry is emailed to you',
    // Only ever to the owner's own address, so the form cannot be used to send mail to anyone else.
    job: (e, _s, o) => (o.email ? { action: 'GMAIL_SEND_EMAIL', arguments: { recipient_email: o.email, subject: `New entry from ${o.app}`.slice(0, 120), body: lines(e), is_html: false } } : null),
  },
]

export const destination = (id: string): Destination | undefined => DESTINATIONS.find(d => d.id === id)

export interface Choice extends Settings { on: boolean }
export type Choices = Partial<Record<DestinationId, Choice>>

/** What is saved is read as untrusted: unknown destinations and malformed settings are dropped. */
export function readChoices(raw: unknown): Choices {
  const out: Choices = {}
  const saved = (raw as { destinations?: Record<string, unknown> } | null)?.destinations ?? {}
  for (const d of DESTINATIONS) {
    const c = saved[d.id] as Choice | undefined
    if (!c || typeof c !== 'object') continue
    const value = d.ask ? d.ask.read(String(c[d.ask.setting] ?? '')) : null
    out[d.id] = { on: c.on === true && (!d.ask || !!value), ...(d.ask && value ? { [d.ask.setting]: value } : {}) }
  }
  return out
}

export const anyOn = (choices: Choices) => Object.values(choices).some(c => c?.on)
export const FORMS_SERVICE = 'form-forward'
