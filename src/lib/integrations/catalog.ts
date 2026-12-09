// One-touch integrations: the services a project can connect to by choosing one and pasting a key, plus "any API" and "any OpenAI-compatible AI".
// Each entry says exactly how to talk to the service (address, how the key is sent, one harmless call that proves the key works). From that, the
// generator writes the same server function and the same small client every time, so nothing depends on the AI builder getting the call right.
// The key never goes in the app's browser code: it lives in the person's vault and is read by the server function as an environment variable.

import { isSafeBaseUrl, PROVIDERS } from '../own-model'

export type AuthKind = 'bearer' | 'header' | 'query' | 'basic' | 'none'
export type Group = 'AI' | 'Email and messages' | 'Data and docs' | 'Automation' | 'Any API'
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface SecretField { name: string; label: string; placeholder: string }

export interface Service {
  id: string
  name: string
  group: Group
  /** What the person can do with it, in one plain line. */
  does: string
  /** 'ai' = a chat model, 'rest' = any call to an address, 'webhook' = send a message to one address the person pastes. */
  kind: 'ai' | 'rest' | 'webhook'
  baseUrl: string
  auth: { kind: AuthKind; name?: string }
  /** Sent with every call (a version header the service insists on). */
  headers?: Record<string, string>
  secrets: SecretField[]
  /** A harmless read that proves the key is accepted. Absent: the key cannot be checked without sending something. */
  test?: { method: 'GET'; path: string }
  /** The server function only forwards to paths that start with one of these. */
  allow: string[]
  methods: Method[]
  /** For AI: how to talk to it. Gemini, OpenAI, Groq, Mistral, DeepSeek, xAI and OpenRouter all speak the OpenAI style. */
  aiStyle?: 'openai' | 'anthropic'
  docs: string
}

const KEY = (name: string, hint = ''): SecretField => ({ name, label: 'API key', placeholder: hint })

/** The AI companies, taken from the list the own-key feature already uses so the two can never disagree about an address. */
const AI: Service[] = PROVIDERS.filter(p => p.baseUrl && p.id !== 'bedrock' && p.id !== 'custom').map(p => ({
  id: p.id === 'google' ? 'gemini' : p.id,
  name: p.label.replace(/\s*\(.*\)$/, ''),
  group: 'AI' as const,
  does: 'Ask a language model questions from your app.',
  kind: 'ai' as const,
  baseUrl: p.baseUrl,
  auth: { kind: 'bearer' as const },
  secrets: [KEY(`${(p.id === 'google' ? 'GEMINI' : p.id).toUpperCase()}_API_KEY`, p.keyHint)],
  test: { method: 'GET' as const, path: '/models' },
  allow: ['/chat/completions', '/models'],
  methods: ['GET', 'POST'] as Method[],
  aiStyle: 'openai' as const,
  docs: p.baseUrl,
}))

const ANTHROPIC: Service = {
  id: 'anthropic', name: 'Claude (Anthropic)', group: 'AI', does: 'Ask Claude questions from your app.', kind: 'ai',
  baseUrl: 'https://api.anthropic.com/v1', auth: { kind: 'header', name: 'x-api-key' }, headers: { 'anthropic-version': '2023-06-01' },
  secrets: [KEY('ANTHROPIC_API_KEY', 'sk-ant-…')], test: { method: 'GET', path: '/models' }, allow: ['/messages', '/models'], methods: ['GET', 'POST'],
  aiStyle: 'anthropic', docs: 'https://docs.anthropic.com/en/api',
}

const REST: Service[] = [
  { id: 'resend', name: 'Resend', group: 'Email and messages', does: 'Send email from your app.', kind: 'rest', baseUrl: 'https://api.resend.com', auth: { kind: 'bearer' },
    secrets: [KEY('RESEND_API_KEY', 're_…')], test: { method: 'GET', path: '/domains' }, allow: ['/emails', '/domains', '/audiences', '/contacts'], methods: ['GET', 'POST', 'PATCH', 'DELETE'], docs: 'https://resend.com/docs/api-reference' },
  { id: 'sendgrid', name: 'SendGrid', group: 'Email and messages', does: 'Send email from your app.', kind: 'rest', baseUrl: 'https://api.sendgrid.com/v3', auth: { kind: 'bearer' },
    secrets: [KEY('SENDGRID_API_KEY', 'SG.…')], test: { method: 'GET', path: '/scopes' }, allow: ['/mail/send', '/scopes', '/marketing'], methods: ['GET', 'POST', 'PUT', 'DELETE'], docs: 'https://docs.sendgrid.com/api-reference' },
  { id: 'twilio', name: 'Twilio', group: 'Email and messages', does: 'Send SMS and WhatsApp messages.', kind: 'rest', baseUrl: 'https://api.twilio.com/2010-04-01', auth: { kind: 'basic' },
    secrets: [{ name: 'TWILIO_ACCOUNT_SID', label: 'Account SID', placeholder: 'AC…' }, { name: 'TWILIO_AUTH_TOKEN', label: 'Auth token', placeholder: '' }],
    allow: ['/Accounts'], methods: ['GET', 'POST'], docs: 'https://www.twilio.com/docs/usage/api' },
  { id: 'notion', name: 'Notion', group: 'Data and docs', does: 'Read and write Notion pages and databases.', kind: 'rest', baseUrl: 'https://api.notion.com/v1', auth: { kind: 'bearer' }, headers: { 'Notion-Version': '2022-06-28' },
    secrets: [KEY('NOTION_API_KEY', 'secret_… or ntn_…')], test: { method: 'GET', path: '/users/me' }, allow: ['/users', '/pages', '/databases', '/search', '/blocks'], methods: ['GET', 'POST', 'PATCH', 'DELETE'], docs: 'https://developers.notion.com/reference' },
  { id: 'airtable', name: 'Airtable', group: 'Data and docs', does: 'Read and write Airtable tables.', kind: 'rest', baseUrl: 'https://api.airtable.com/v0', auth: { kind: 'bearer' },
    secrets: [KEY('AIRTABLE_API_KEY', 'pat…')], test: { method: 'GET', path: '/meta/bases' }, allow: ['/meta', '/app'], methods: ['GET', 'POST', 'PATCH', 'DELETE'], docs: 'https://airtable.com/developers/web/api' },
  { id: 'github', name: 'GitHub', group: 'Data and docs', does: 'Read repositories, issues and more.', kind: 'rest', baseUrl: 'https://api.github.com', auth: { kind: 'bearer' }, headers: { 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json' },
    secrets: [KEY('GITHUB_TOKEN', 'ghp_… or github_pat_…')], test: { method: 'GET', path: '/user' }, allow: ['/user', '/repos', '/search', '/orgs'], methods: ['GET', 'POST', 'PATCH'], docs: 'https://docs.github.com/en/rest' },
  { id: 'hubspot', name: 'HubSpot', group: 'Data and docs', does: 'Create and read contacts and deals.', kind: 'rest', baseUrl: 'https://api.hubapi.com', auth: { kind: 'bearer' },
    secrets: [KEY('HUBSPOT_ACCESS_TOKEN', 'pat-…')], test: { method: 'GET', path: '/crm/v3/objects/contacts?limit=1' }, allow: ['/crm'], methods: ['GET', 'POST', 'PATCH', 'DELETE'], docs: 'https://developers.hubspot.com/docs/api/overview' },
]

const WEBHOOKS: Service[] = [
  { id: 'slack', name: 'Slack message', group: 'Automation', does: 'Post a message to a Slack channel.', kind: 'webhook', baseUrl: 'https://hooks.slack.com', auth: { kind: 'none' },
    secrets: [{ name: 'SLACK_WEBHOOK_URL', label: 'Incoming webhook URL', placeholder: 'https://hooks.slack.com/services/…' }], allow: [], methods: ['POST'], docs: 'https://api.slack.com/messaging/webhooks' },
  { id: 'zapier', name: 'Zapier', group: 'Automation', does: 'Start a Zap from your app, which opens thousands of other apps.', kind: 'webhook', baseUrl: 'https://hooks.zapier.com', auth: { kind: 'none' },
    secrets: [{ name: 'ZAPIER_WEBHOOK_URL', label: 'Catch Hook URL', placeholder: 'https://hooks.zapier.com/hooks/catch/…' }], allow: [], methods: ['POST'], docs: 'https://zapier.com/apps/webhook/integrations' },
  { id: 'make', name: 'Make', group: 'Automation', does: 'Start a Make scenario from your app.', kind: 'webhook', baseUrl: 'https://hook.make.com', auth: { kind: 'none' },
    secrets: [{ name: 'MAKE_WEBHOOK_URL', label: 'Webhook URL', placeholder: 'https://hook.eu1.make.com/…' }], allow: [], methods: ['POST'], docs: 'https://www.make.com/en/help/tools/webhooks' },
  { id: 'n8n', name: 'n8n', group: 'Automation', does: 'Start an n8n workflow from your app.', kind: 'webhook', baseUrl: '', auth: { kind: 'none' },
    secrets: [{ name: 'N8N_WEBHOOK_URL', label: 'Webhook URL', placeholder: 'https://your-n8n.example/webhook/…' }], allow: [], methods: ['POST'], docs: 'https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/' },
]

export const SERVICES: Service[] = [...AI, ANTHROPIC, ...REST, ...WEBHOOKS]
export const serviceById = (id: string): Service | undefined => SERVICES.find(s => s.id === id)

// ── any API, and any OpenAI-compatible AI ─────────────────────────────────────────────────────────

export interface CustomApi {
  /** Short name used in file names: letters, digits and dashes. */
  name: string
  baseUrl: string
  auth: { kind: AuthKind; name?: string }
  /** Only paths under this are forwarded. Default "/". */
  allowPrefix: string
  methods: Method[]
  /** A harmless GET that proves the key works. Optional. */
  testPath?: string
  /** 'ai' when the address speaks the OpenAI chat style. */
  kind: 'rest' | 'ai'
}

export const slugName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30)
const HEADER_NAME = /^[A-Za-z][A-Za-z0-9-]{0,39}$/

export function validateCustom(c: Partial<CustomApi>): string[] {
  const out: string[] = []
  if (!c.name || slugName(c.name).length < 2) out.push('Give it a short name.')
  if (!c.baseUrl || !isSafeBaseUrl(c.baseUrl)) out.push('The address must be a public https:// address.')
  if (c.baseUrl && /[?#]/.test(c.baseUrl)) out.push('Leave the question mark part out of the address; it is added per call.')
  const a = c.auth
  if (!a || !['bearer', 'header', 'query', 'basic', 'none'].includes(a.kind)) out.push('Say how the key is sent.')
  if (a && (a.kind === 'header' || a.kind === 'query') && !(a.name && (a.kind === 'header' ? HEADER_NAME.test(a.name) : /^[A-Za-z_][A-Za-z0-9_-]{0,39}$/.test(a.name)))) out.push('Give the name the key is sent under.')
  if (c.allowPrefix && (!c.allowPrefix.startsWith('/') || /\.\.|\/\/|[?#\s]/.test(c.allowPrefix))) out.push('The allowed path must start with / and have no .. or ?.')
  if (!c.methods?.length || c.methods.some(m => !['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(m))) out.push('Choose which calls the app may make.')
  if (c.testPath && (!c.testPath.startsWith('/') || /\.\.|\/\/|\s/.test(c.testPath))) out.push('The test path must start with / and have no ..')
  return out
}

// A short fingerprint of the address a custom key was given for.
const addressMark = (url: string): string => {
  let h = 2166136261
  for (const c of new URL(url).origin.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0).toString(36).toUpperCase()
}

/**
 * A custom API as a Service, so one generator and one test routine handle everything. SECURITY: its key is kept under a name of its own that includes
 * the address it was given for. A custom service therefore can never be handed a key saved for a built-in service (naming one "anthropic" gets
 * nothing), and pointing an existing one at another server finds no key.
 */
export function customService(c: CustomApi): Service {
  const slug = slugName(c.name)
  const key = slug.toUpperCase().replace(/-/g, '_')
  return {
    id: slug, name: c.name.trim(), group: 'Any API', does: c.kind === 'ai' ? 'Ask this AI from your app.' : 'Call this API from your app.', kind: c.kind,
    baseUrl: c.baseUrl.replace(/\/+$/, ''), auth: c.auth, secrets: c.auth.kind === 'none' ? [] : [{ name: `CUSTOM_${key}_${addressMark(c.baseUrl)}_API_KEY`, label: 'API key', placeholder: '' }],
    test: c.testPath ? { method: 'GET', path: c.testPath } : undefined,
    allow: [c.kind === 'ai' ? '/chat/completions' : (c.allowPrefix || '/')], methods: c.kind === 'ai' ? ['GET', 'POST'] : c.methods,
    aiStyle: c.kind === 'ai' ? 'openai' : undefined, docs: c.baseUrl,
  }
}

/** The environment variable names a service needs, for the vault and the notes. */
export const secretNames = (s: Service): string[] => s.secrets.map(x => x.name)
