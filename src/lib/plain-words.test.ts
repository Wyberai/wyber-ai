import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import * as words from './plain-words'
import { dataVerdict, plainFixError, plainName, plainScanError, removeKeyRequest } from './plain-security'

/** Words someone who does not build software would not be expected to know. */
const TECHNICAL = /\b(database|RLS|row[- ]level|webhooks?|OAuth|schema|tables?|anon|env|environment variables?|repo(sitory)?|github|commit|deploy\w*|endpoint|backend|server|SDK|npm|packages?|dependenc\w+|CVE|vulnerabilit\w+|client code|DNS|CNAME|meta tags?|sitemap|robots|JSON|SQL|token|CORS|auth|CRUD|payload|sandbox|Postgres|connectors?|IDE|chrome|SEO|CSS|MCP|Next\.js|TypeScript|checkout flow)\b/i
// The company a person signs up with, and the names a payment company gives its own codes, have to be said.
const ALLOWED = /Supabase|API key/g
const technical = (text: string) => TECHNICAL.exec(text.replace(ALLOWED, ''))?.[0] ?? null

const everyString = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') out.push(value)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) everyString(v, out)
  return out
}
const read = (p: string) => fs.readFileSync(p, 'utf8')
/** The sentences written straight into a component. */
const sentences = (source: string) => [...source.matchAll(/>\s*([A-Z][^<>{}=;]{12,}?)\s*</g)].map(m => m[1])

describe('General view speaks plainly', () => {
  it('has no technical words in any of its own wording', () => {
    // The names on the left of PLAIN_BASICS are the developer names being replaced; only what is shown is checked.
    for (const text of everyString(words)) expect(technical(text), text).toBeNull()
  })
  it('has none written into the plain security screen', () => {
    const found = sentences(read('src/components/editor/PlainSecurity.tsx'))
    expect(found.length).toBeGreaterThan(6)
    for (const text of found) expect(technical(text), text).toBeNull()
  })
  it('uses the check’s own list, so a new check cannot appear without plain words', () => {
    const ids = [...read('src/lib/seo-beast-checklist.ts').matchAll(/id: '([a-z0-9-]+)', label:/g)].map(m => m[1])
    expect(ids.length).toBeGreaterThan(10)
    expect(Object.keys(words.PLAIN_GOOGLE_CHECKS).sort()).toEqual(ids.sort())
  })
  it('would notice technical words if they came back', () => {
    expect(technical('Enable RLS on your table')).toBe('RLS')
    expect(technical('Connect with Supabase')).toBeNull()
  })
})

describe('what stays for Developer mode', () => {
  it('project addresses, the technical files and the booking trial', () => {
    const window = read('src/components/editor/SupabaseConnector.tsx')
    expect(window).toContain("{developer && <div style={{ fontSize: 12, color: 'var(--app-text-3)', fontFamily: 'monospace' }}>{connected.config?.url}</div>}")
    expect(window).toContain('{developer && project?.id && <BookingBackendSetup ')
    expect(read('src/components/editor/KnowledgePanel.tsx')).toContain('{developer && projectId && <ProjectGuide ')
  })
  // 7 Dec: the founder asked that anyone can make their keys on the provider's site in another tab and paste them here.
  it('pasting database keys is open to everyone, with the steps, and the window can still be closed', () => {
    const window = read('src/components/editor/SupabaseConnector.tsx')
    expect(window).not.toContain('{developer && (<>')
    expect(window).toContain('Open Supabase in a new tab')
    expect(window).toContain('never the secret one')
    expect(window).toContain("{tc('cancel')}</button>")
  })
})

describe('the plain security screen', () => {
  const report = { reachable: true, findings: [], publicRead: [] }

  it('names what is not protected', () => {
    expect(dataVerdict({ ...report, findings: [{ table: 'customer_orders', severity: 'critical' }, { table: 'customer_orders', severity: 'high' }] })).toEqual({ kind: 'problem', names: ['customer_orders'] })
    expect(plainName('customer_orders')).toBe('customer orders')
  })
  it('does not call it fine when nothing could be reached', () => {
    expect(dataVerdict({ ...report, reachable: false })).toEqual({ kind: 'unreachable' })
  })
  it('never says the app is safe', () => {
    expect(dataVerdict(report)).toEqual({ kind: 'nothing-found', open: [] })
    const screen = read('src/components/editor/PlainSecurity.tsx')
    expect(screen).toContain('It does not check everything.')
    expect(sentences(screen).join(' ')).not.toMatch(/\b(is|are) (safe|secure)\b|all clear|fully protected/i)
  })
  it('never shows the service’s own error text', () => {
    for (const [status, message] of [[500, 'Scan failed: pg error at 10.0.0.1'], [400, 'Supabase is not connected for this project.'], [429, 'x'], [401, 'Unauthorized']] as const) expect(plainScanError(status, message).text).not.toContain(message)
    expect(plainScanError(400, 'Supabase is not connected for this project.').notConnected).toBe(true)
    expect(plainFixError('Auto-fix needs the Supabase Management connection (OAuth).')).toMatch(/permission/)
  })
  it('changes saved data only after the person agrees, and looks again before calling it done', () => {
    const screen = read('src/components/editor/PlainSecurity.tsx')
    expect(screen).toContain('disabled={!agreed || !!busy}')
    expect(screen).toContain('await check();')
    expect(screen).toContain('Parts of my app may stop showing it')
  })
  it('fills the chat box without sending, and the request repeats no key', () => {
    const screen = read('src/components/editor/PlainSecurity.tsx')
    expect(screen).toContain("new CustomEvent('wyber-fill-input'")
    expect(screen).not.toContain("'wyber:chat-prompt'")
    expect(removeKeyRequest(['src/config.ts'])).toContain('src/config.ts')
    expect(removeKeyRequest.length).toBe(1)
  })
  it('keeps every technical check one press away, in both editors', () => {
    expect(read('src/components/editor/PlainSecurity.tsx')).toContain("'Show technical details'")
    expect(read('src/components/editor/RightPanel.tsx')).toContain("view === 'simple' && !wyberCloudConnected")
    expect(read('src/components/editor/MobileRightPanel.tsx')).toContain('<PlainSecurity ')
    for (const name of ['SecurityBeastPanel', 'LaunchReadinessPanel', 'FounderChecklistPanel']) expect(read('src/components/editor/RightPanel.tsx')).toContain(`<${name} `)
  })
})

describe('everyday screens', () => {
  const lines = (file: string, keys: string[]) => keys.map(key => {
    const found = new RegExp('\\b' + key + ": '((?:[^'\\\\]|\\\\.)*)'").exec(read(file))
    expect(found, key).not.toBeNull()
    return found![1]
  })
  it('use plain words for pictures, saved versions and publishing', () => {
    const text = [
      ...lines('src/lib/i18n/dict/editor-design.ts', ['noImagesYetHint', 'pinTooltip', 'directiveRatioLabel', 'generatedImageInSource']),
      ...lines('src/lib/i18n/dict/editor-shell.ts', ['vhEmptyTitle', 'vhEmptyHint', 'vhSaveSnapshotBtn']),
      ...lines('src/lib/i18n/dict/editor-topbar.ts', ['securityCheckMessage', 'securityCheckSuffix', 'checkingDns', 'verifyDns', 'dnsNotVerifiedYet']),
    ]
    for (const line of text) { expect(technical(line), line).toBeNull(); expect(line).not.toMatch(/snapshot|directive|in source|anonymous|exposure|propagat/i) }
  })
  it('name the DNS setting only where the person has to find it by that name', () => {
    for (const line of lines('src/lib/i18n/dict/editor-topbar.ts', ['domainStepsInstructions', 'addDnsRecord'])) expect(line).toMatch(/DNS record/)
  })
})
