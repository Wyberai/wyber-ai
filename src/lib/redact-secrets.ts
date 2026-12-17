// Takes keys and passwords out of anything a person types or attaches, BEFORE it is shown in the chat, sent to the AI or saved. Used in the browser (so
// the key does not leave the device) and again on the server (so a hand-made request or an old tab cannot put one into storage).
//
// It recognises keys by their shape, and by being introduced as one ("my secret key is ..."). A key with no recognisable shape pasted on its own with no
// words around it cannot be told apart from any other text, so this lowers the risk; it does not remove it.
import { KNOWN_KEY_SHAPES, isRealLookingKey } from './security-scan'

export interface Redaction { text: string; found: string[] }

const hidden = (name: string) => `[hidden: ${name}]`
const global = (p: RegExp) => new RegExp(p.source, p.flags.includes('g') ? p.flags : p.flags + 'g')

const EXTRA: { name: string; pattern: RegExp }[] = [
  { name: 'Private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g },
  { name: 'Stripe test secret key', pattern: /\b[sr]k_test_[0-9a-zA-Z]{20,}/g },
  { name: 'WyberAi key', pattern: /\bwyb_[A-Za-z0-9_-]{20,}/g },
]

// "razorpay secret: Xy12...", "API_KEY=abc123...", "password is Hunter2Hunter2". The value must mix letters and digits, so ordinary words are left alone.
const NAMED = /((?:api[ _-]?key|secret(?:[ _-]?(?:access[ _-]?)?key)?|auth[ _-]?token|access[ _-]?token|client[ _-]?secret|token|password|passwd)["']?\s*(?:is\s+|[:=]\s*|is\s*[:=]\s*)["'`]?)([^\s"'`,;<>()\[\]{}]{10,})/gi
const mixed = (v: string) => /[A-Za-z]/.test(v) && /\d/.test(v) && !/^(https?:\/\/|process\.env|import\.meta)/i.test(v) && !/^[A-Z0-9]*(_[A-Z0-9]+)+$/.test(v)

// A signed token says what it is. The public ("anon") one is meant to be in apps; a service key or someone's sign-in is not.
const TOKEN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g
function isPrivateToken(token: string): boolean {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const role = (JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4))) as { role?: string }).role
    return role === 'service_role' || role === 'authenticated'
  } catch { return false }
}

export function redactSecrets(input: string): Redaction {
  if (!input) return { text: input, found: [] }
  const found = new Set<string>()
  let text = input.replace(TOKEN, token => {
    if (!isPrivateToken(token)) return token
    found.add('Private sign-in key')
    return hidden('Private sign-in key')
  }).replace(/\b(refresh_token=)[A-Za-z0-9_-]{8,}/g, (_m, lead: string) => { found.add('Sign-in link'); return lead + hidden('Sign-in link') })
  for (const { name, pattern } of [...EXTRA, ...KNOWN_KEY_SHAPES]) {
    text = text.replace(global(pattern), m => {
      if (name !== 'Private key' && name !== 'Database connection string' && !isRealLookingKey(m)) return m
      found.add(name)
      return hidden(name)
    })
  }
  text = text.replace(NAMED, (whole, lead: string, value: string) => {
    if (!mixed(value) || !isRealLookingKey(value)) return whole
    found.add('Key or password')
    return lead + hidden('Key or password')
  })
  return { text, found: [...found] }
}

export const redactText = (s: string): string => redactSecrets(s).text

/** Cleans every string inside a value (chat history, attached text), leaving its shape alone. */
export function redactDeep<T>(value: T): T {
  // An attached picture is one very long run of letters: it is left exactly as it is.
  if (typeof value === 'string') return (value.startsWith('data:') || (value.length > 4000 && /^[A-Za-z0-9+/=]+$/.test(value)) ? value : redactText(value)) as T
  if (Array.isArray(value)) return value.map(v => redactDeep(v)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, redactDeep(v)])) as T
  return value
}

/** Files that hold secrets by their nature: they are never uploaded to the project's public file storage. */
export const isSecretFileName = (name: string): boolean => /(^|\/)\.env(\.[\w-]+)?$|\.(pem|key|p12|pfx|keystore|jks)$|(^|\/)(id_rsa|id_ed25519|credentials(\.json)?|service[-_]?account.*\.json)$/i.test(name)

export const HIDDEN_KEY_NOTICE = 'I hid what looked like a secret key before it was sent or saved. Do not paste keys into the chat: paste them in Connectors, the Payments tab or Settings, where they are stored encrypted. If this key has been shown to anyone, replace it with a new one.'
