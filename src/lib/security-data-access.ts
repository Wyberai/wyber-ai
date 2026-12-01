// Who can read and change whose data: the part of app security that goes wrong most often in generated apps. These read
// the project's own SQL and server files. They cannot see rules changed directly in a database (rls-scan.ts probes a
// live one), and passing them does not prove access is correct.

type FileVal = { content?: string; language?: string } | string
const text = (v: FileVal): string => (typeof v === 'string' ? v : (v?.content ?? ''))

const sqlOf = (files: Record<string, FileVal>): string =>
  Object.entries(files)
    .filter(([p]) => p.endsWith('.sql'))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => text(v).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' '))
    .join('\n;\n')

const NAME = String.raw`((?:"?\w+"?\s*\.\s*)?"?\w+"?)`
/** `"public"."Orders"` and `orders` are the same table; a table in another schema keeps its schema. */
const tableName = (raw: string): string => raw.replace(/["\s]/g, '').toLowerCase().replace(/^public\./, '')

export const hasSql = (files: Record<string, FileVal>): boolean => Object.keys(files).some(p => p.endsWith('.sql'))

/** Tables the project's SQL creates (in the public schema) without ever switching row-level security on. */
export function tablesWithoutRls(files: Record<string, FileVal>): string[] {
  const sql = sqlOf(files)
  const created = [...sql.matchAll(new RegExp(String.raw`\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?${NAME}`, 'gi'))].map(m => tableName(m[1]))
  const enabled = new Set([...sql.matchAll(new RegExp(String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${NAME}\s+(?:force\s+row\s+level\s+security\s*,\s*)?enable\s+row\s+level\s+security`, 'gi'))].map(m => tableName(m[1])))
  return [...new Set(created)].filter(t => !t.includes('.') && !enabled.has(t))
}

/** Policies that let anyone change or delete any row. Public inserts (a contact form) are left alone. */
export function openWritePolicies(files: Record<string, FileVal>): string[] {
  const found: string[] = []
  for (const [statement] of sqlOf(files).matchAll(/\bcreate\s+policy\b[^;]*/gi)) {
    const command = (/\bfor\s+(all|select|insert|update|delete)\b/i.exec(statement)?.[1] ?? 'all').toLowerCase()
    if (command === 'select' || command === 'insert') continue
    if (/\bto\s+service_role\b(?!\s*,)/i.test(statement) || /\bas\s+restrictive\b/i.test(statement)) continue
    const using = /\busing\s*\(\s*true\s*\)/i.test(statement)
    const check = /\bwith\s+check\s*\(\s*true\s*\)/i.test(statement)
    // For UPDATE and ALL, an open USING decides which existing rows can be touched.
    if (using || (check && !/\busing\s*\(/i.test(statement))) found.push(/\bpolicy\s+("[^"]+"|\w+)\s+on\s+([\w."]+)/i.exec(statement)?.slice(1, 3).join(' on ') ?? 'a policy')
  }
  return found
}

// Services whose keys must stay on a server: whoever has the key can spend the owner's money or send as them.
const PRIVATE_SERVICES: [string, RegExp][] = [
  ['OpenAI', /api\.openai\.com/i], ['Anthropic', /api\.anthropic\.com/i], ['Groq', /api\.groq\.com/i],
  ['Stripe', /api\.stripe\.com/i], ['Razorpay', /api\.razorpay\.com/i], ['Resend', /api\.resend\.com/i],
  ['SendGrid', /api\.sendgrid\.com/i], ['Twilio', /api\.twilio\.com/i],
]
const RUNS_ON_SERVER = /(^|\/)(api|server|functions)\/|\.server\.[tj]sx?$/
// Settings files and scripts are not shipped to visitors.
const NOT_SHIPPED = /(^|\/)(scripts|node_modules)\/|\.(config|test|spec)\.[cm]?[tj]sx?$/

/** Browser or phone code that calls one of those services directly, so the key has to be inside the app. */
export function privateServiceCallsInApp(files: Record<string, FileVal>): { file: string; service: string }[] {
  const found: { file: string; service: string }[] = []
  for (const [p, v] of Object.entries(files)) {
    if (!/\.(ts|tsx|js|jsx|mjs|html)$/.test(p) || RUNS_ON_SERVER.test(p) || NOT_SHIPPED.test(p)) continue
    const code = text(v).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/[^\n]*/gm, ' ')
    // Only a request counts. A link to the service's website or documentation does not.
    for (const [service, host] of PRIVATE_SERVICES) {
      if (new RegExp(String.raw`(?:fetch|axios(?:\.\w+)?|\.open|baseURL\s*:|\burl\s*:|_(?:URL|ENDPOINT)\s*=|(?:url|endpoint|Url|Endpoint)\s*=)\s*\(?\s*(?:['"]\w+['"]\s*,\s*)?['"\`]https://` + host.source, 'i').test(code)) found.push({ file: p, service })
    }
  }
  return found
}

/** Server routes that use the all-access database key and show no sign of checking who is calling. */
export function serviceKeyRoutesWithoutAuth(files: Record<string, FileVal>): string[] {
  return Object.entries(files)
    .filter(([p]) => /(^|\/)api\//.test(p) && /\.(ts|js|tsx)$/.test(p))
    .filter(([, v]) => {
      const code = text(v)
      return /SERVICE_ROLE/.test(code) && !/getUser\s*\(|getSession\s*\(|authorization|signature|constructEvent|timingSafeEqual|CRON_SECRET|webhook_secret|WEBHOOK_SECRET/i.test(code)
    })
    .map(([p]) => p)
}
