// Scans generated project files for secrets that should never leave the
// server: a Supabase anon key is public-by-design (RLS is the real boundary),
// but a service-role key or other high-privilege credential embedded in
// client code is a full database compromise. This runs before publish/export
// so we catch it before it reaches a user's browser.

type FileVal = { content?: string; language?: string } | string

const fileContent = (v: FileVal | undefined): string =>
  v == null ? '' : typeof v === 'string' ? v : (v.content ?? '')

// Supabase service-role JWTs carry `"role":"service_role"` in the (base64)
// payload segment — detect the literal substring rather than fully decoding,
// since the encoded form is deterministic for that claim.
const SERVICE_ROLE_JWT = /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]*(?:c2VydmljZV9yb2xl|InNlcnZpY2Vfcm9sZSI)[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]+/

const SECRET_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: 'Supabase service-role key', pattern: SERVICE_ROLE_JWT },
  { name: 'AWS access key', pattern: /AKIA[0-9A-Z]{16}/ },
  { name: 'Generic private key block', pattern: /-----BEGIN (RSA |EC )?PRIVATE KEY-----/ },
  { name: 'Stripe secret key', pattern: /sk_live_[0-9a-zA-Z]{20,}/ },
  { name: 'Stripe restricted key', pattern: /rk_live_[0-9a-zA-Z]{20,}/ },
  { name: 'OpenAI/Anthropic-style secret key', pattern: /\bsk-[a-zA-Z0-9]{20,}\b/ },
  { name: 'GitHub token', pattern: /\b(ghp_[a-zA-Z0-9]{36}|gho_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{22,})\b/ },
  { name: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Slack token', pattern: /\bxox[baprs]-[a-zA-Z0-9-]{10,}\b/ },
  { name: 'SendGrid API key', pattern: /\bSG\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9_-]{43}\b/ },
  // A raw Postgres connection string (WyberCloud's own, or any other) carries
  // its password in plain sight. Unlike a Supabase anon key — public by
  // design, RLS is the real boundary — there is no safe-to-expose credential
  // for a direct database connection at all. Any appearance of one in client
  // code is a full database compromise.
  { name: 'Database connection string', pattern: /\bpostgres(?:ql)?:\/\/[^\s'"`]+:[^\s'"`@]+@[^\s'"`]+/i },
]

// Key formats with a recognisable shape. Models and people often write made-up examples ("sk-proj-your-key-here"), so a
// match that is plainly a placeholder does not count.
const KEY_FORMATS: { name: string; pattern: RegExp }[] = [
  // Current OpenAI keys carry "-" and "_" inside, which the older pattern above stops at.
  { name: 'OpenAI secret key', pattern: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/g },
  { name: 'Anthropic secret key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: 'OpenRouter key', pattern: /\bsk-or-v1-[a-f0-9]{40,}/g },
  // sb_publishable_ is the public one and is not matched.
  { name: 'Supabase secret key', pattern: /\bsb_secret_[A-Za-z0-9_-]{20,}/g },
  // Needs a digit as well as length, so a long snake_case name starting "re_" is not taken for a key.
  { name: 'Resend API key', pattern: /\bre_(?=[A-Za-z_]*\d)[A-Za-z0-9]{6,}_?[A-Za-z0-9]{18,}\b/g },
  { name: 'Stripe webhook secret', pattern: /\bwhsec_[A-Za-z0-9]{24,}/g },
  { name: 'Supabase account token', pattern: /\bsbp_[a-f0-9]{40}\b/g },
  { name: 'Groq key', pattern: /\bgsk_[A-Za-z0-9]{40,}/g },
  { name: 'xAI key', pattern: /\bxai-[A-Za-z0-9]{40,}/g },
  { name: 'Hugging Face token', pattern: /\bhf_[A-Za-z0-9]{30,}/g },
  { name: 'Replicate token', pattern: /\br8_[A-Za-z0-9]{37,}/g },
  { name: 'Telegram bot token', pattern: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/g },
  { name: 'GitHub app token', pattern: /\bgh[su]_[A-Za-z0-9]{36}\b/g },
]

// Keys with no recognisable shape (Twilio, Razorpay, PayPal and others) are found by the name they are given. The value
// must be a literal: reading it from the environment is fine. A prefix such as VITE_ is covered, because that is exactly
// what puts a value into the browser bundle.
const SECRET_NAMES = '(?:TWILIO_AUTH_TOKEN|RAZORPAY_KEY_SECRET|RAZORPAY_SECRET|PAYPAL_CLIENT_SECRET|CLIENT_SECRET|OPENAI_API_KEY|ANTHROPIC_API_KEY|STRIPE_SECRET_KEY|AWS_SECRET_ACCESS_KEY|SENDGRID_API_KEY|RESEND_API_KEY|SERVICE_ROLE_KEY|MAILGUN_API_KEY|WHATSAPP_ACCESS_TOKEN|TELEGRAM_BOT_TOKEN)'
const NAMED_IN_CODE = new RegExp(`${SECRET_NAMES}["']?\\s*[:=]\\s*["'\`]([A-Za-z0-9+/_.=:-]{16,})["'\`]`, 'g')
// .env files do not quote their values.
const NAMED_IN_ENV_FILE = new RegExp(`^[ \\t]*(?:export[ \\t]+)?[A-Z0-9_]*${SECRET_NAMES}[ \\t]*=[ \\t]*([A-Za-z0-9+/_.=:-]{16,})[ \\t]*$`, 'gm')

const PLACEHOLDER = /your|example|placeholder|change[_-]?me|replace|dummy|sample|insert|x{6,}|X{6,}|\.{3}|0{10,}/i
const looksReal = (value: string) => !PLACEHOLDER.test(value) && new Set(value.slice(-16)).size > 4

// A value given to a secret-sounding name can also be the NAME of a variable or a setting ('SUPABASE_SERVICE_ROLE_KEY',
// 'client_secret_post'): real keys mix in digits or both letter cases.
const isJustAName = (value: string) => /^[A-Z0-9]*(_[A-Z0-9]+)+$/.test(value) || /^[a-z]+([_.-][a-z]+)+$/.test(value)
const anyReal = (content: string, pattern: RegExp, group = 0) => [...content.matchAll(pattern)].some(m => looksReal(m[group]) && !(group && isJustAName(m[group])))

const globalOf = (p: RegExp) => new RegExp(p.source, p.flags.includes('g') ? p.flags : p.flags + 'g')

// A database address on this computer, in a container, or at an example domain is not a leaked credential, and neither is a password that is
// plainly a stand-in. CI files, scripts and tests are full of these.
const SAFE_DB_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|host\.docker\.internal|postgres|db|database|[\w.-]*\.(example\.(com|org|net)|invalid|test|local|localhost))$/i
const TRIVIAL_DB_PASSWORD = /^(p|pass|password|passwd|pwd|secret|changeme|postgres|root|test|example|x{3,}|\*+|<[^>]*>|\[[^\]]*\]|\{[^}]*\}|\$\{[^}]*\}|\$[A-Za-z_]\w*)$/i

/** Whether a match is a made-up example rather than a real credential. */
function isPlaceholderMatch(name: string, value: string): boolean {
  if (name === 'Database connection string') {
    const m = /^postgres(?:ql)?:\/\/([^:\s/]*):([^@\s]*)@([^:/\s?]+)/i.exec(value)
    if (!m) return false
    return SAFE_DB_HOST.test(m[3]) || TRIVIAL_DB_PASSWORD.test(m[2]) || PLACEHOLDER.test(value)
  }
  // A private key header or a service-role token is never a stand-in.
  if (name === 'Generic private key block' || name === 'Supabase service-role key') return false
  // Only a plain stand-in is let through (a run of x, "your", "example", dots). A low-variety value is still blocked here: for a key with a
  // fixed prefix, stopping an export by mistake costs less than letting a real key out.
  return PLACEHOLDER.test(value)
}

/** The key shapes known here, for hiding them in typed text (lib/redact-secrets.ts). One list, so the two never drift apart. */
export const KNOWN_KEY_SHAPES: { name: string; pattern: RegExp }[] = [...SECRET_PATTERNS, ...KEY_FORMATS]
export const isRealLookingKey = (value: string) => looksReal(value)

/** What to tell the owner when something is stopped from leaving the editor. */
export function secretBlockedMessage(action: string, findings: { file: string; name: string }[]): string {
  const summary = findings.slice(0, 5).map(f => `${f.name} in ${f.file}`).join('; ')
  return `${action} blocked: exposed secret detected (${summary}). Remove it from the code. If this key has already been public anywhere, replace it with a new one.`
}

export interface SecurityScanResult {
  ok: boolean
  findings: { file: string; name: string }[]
}

/** Scan a single file's content; returns the names of matched secret patterns. */
export function scanFileForSecrets(content: string): string[] {
  if (!content) return []
  const names: string[] = []
  for (const { name, pattern } of SECRET_PATTERNS) {
    if ([...content.matchAll(globalOf(pattern))].some(m => !isPlaceholderMatch(name, m[0]))) names.push(name)
  }
  for (const { name, pattern } of KEY_FORMATS) {
    if (anyReal(content, pattern)) names.push(name)
  }
  // Only when nothing more exact matched, so one key is not reported twice.
  if (!names.length && (anyReal(content, NAMED_IN_CODE, 1) || anyReal(content, NAMED_IN_ENV_FILE, 1))) {
    names.push('Secret key written into the code')
  }
  return names
}

export function scanForExposedSecrets(files: Record<string, FileVal>): SecurityScanResult {
  const findings: { file: string; name: string }[] = []
  for (const [path, val] of Object.entries(files || {})) {
    for (const name of scanFileForSecrets(fileContent(val))) {
      findings.push({ file: path, name })
    }
  }
  return { ok: findings.length === 0, findings }
}
