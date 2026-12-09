import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { scanFileForSecrets, scanForExposedSecrets, secretBlockedMessage } from './security-scan'
import { mobileSharePage } from './rnw-preview/share-page'

// Every key here is made up, and put together at run time so that no key-shaped text is stored in the repository.
const mix = (n: number) => 'A1b2C3d4E5f6G7h8I9j0'.repeat(8).slice(0, n)
const k = (...parts: string[]) => parts.join('')

const REAL_SHAPES: [string, string][] = [
  // These two were caught before this change and must stay caught.
  ['older OpenAI key', k('sk-', mix(48))],
  ['Stripe live key', k('sk_', 'live_', mix(30))],
  ['OpenAI project key', k('sk-', 'proj-', mix(30), '_', mix(30), '-', mix(20))],
  ['OpenAI service account key', k('sk-', 'svcacct-', mix(60))],
  ['Anthropic key with "_"', k('sk-', 'ant-', 'api03-', mix(20), '_', mix(30))],
  ['OpenRouter key', k('sk-', 'or-v1-', 'abcdef0123456789'.repeat(4))],
  ['Supabase secret key', k('sb_', 'secret_', mix(32))],
  ['Resend key', k('re', '_', mix(32))],
  ['Stripe webhook secret', k('wh', 'sec_', mix(32))],
  ['Groq key', k('gs', 'k_', mix(52))],
  ['xAI key', k('xa', 'i-', mix(60))],
  ['Hugging Face token', k('h', 'f_', mix(34))],
  ['Replicate token', k('r8', '_', mix(37))],
  ['Telegram bot token', k('123456789', ':AA', mix(33))],
]

describe('keys that were missed before', () => {
  it.each(REAL_SHAPES)('%s', (_name, key) => {
    expect(scanFileForSecrets(`const key = "${key}"`)).not.toEqual([])
  })

  const value = 'abcdef0123456789abcdef0123456789'
  it.each([
    ['Twilio token in code', `const TWILIO_AUTH_TOKEN = '${value}'`],
    ['Razorpay secret in an object', `const cfg = { RAZORPAY_KEY_SECRET: "${mix(24)}" }`],
    ['a browser-visible VITE_ name', `VITE_OPENAI_API_KEY="${mix(40)}"`],
    ['an unquoted .env line', `PORT=3000\nPAYPAL_CLIENT_SECRET=${mix(40)}\n`],
    ['a quoted property name', `{"SERVICE_ROLE_KEY": "${mix(40)}"}`],
  ])('%s is found by its name', (_name, code) => {
    expect(scanFileForSecrets(code)).toEqual(['Secret key written into the code'])
  })

  it('reports one key once', () => {
    expect(scanFileForSecrets(`OPENAI_API_KEY="${k('sk-', 'proj-', mix(40))}"`)).toEqual(['OpenAI secret key'])
  })
})

describe('what must not block anyone', () => {
  it.each([
    ['reading from the environment', 'const key = process.env.STRIPE_SECRET_KEY\nconst o = { OPENAI_API_KEY: import.meta.env.VITE_OPENAI_API_KEY }'],
    ['placeholders', `const a = "${k('sk-', 'proj-')}your-key-here-your-key-here"\nconst b = "${k('sk-', 'ant-')}xxxxxxxxxxxxxxxxxxxxxxxxxxxx"\nTWILIO_AUTH_TOKEN="your_twilio_auth_token"\nRAZORPAY_KEY_SECRET='xxxxxxxxxxxxxxxxxxxxxxxx'`],
    ['a variable name held as text', "const NAMES = { SERVICE_ROLE_KEY: 'SUPABASE_SERVICE_ROLE_KEY', CLIENT_SECRET: 'client_secret_post' }"],
    ['public keys', `const a = "${k('pk_', 'live_', mix(30))}"\nconst b = "${k('sb_', 'publishable_', mix(30))}"\nconst RAZORPAY_KEY_ID = "${k('rzp_', 'live_', mix(14))}"`],
    ['long ordinary names', 'import { re_validateTheWholeEmailAddressBeforeSending } from "./re_helpers_for_the_signup_form"\nconst hf_total_value = 1'],
  ])('%s', (_name, code) => {
    expect(scanFileForSecrets(code)).toEqual([])
  })

  it('the platform kit, templates and generators contain no key the new rules would block', () => {
    const dirs = ['src/lib/app-spec', 'src/lib/mobile-spec', 'src/lib/saas-spec', 'src/lib/website-spec', 'src/lib/skeletons', 'src/lib/templates']
    const files = ['src/lib/wyber-ui-kit.ts', 'src/lib/wyber-sections.ts', 'src/lib/wyber-store.ts', 'src/lib/connector-infra.ts', 'src/lib/data-table-infra.ts', 'src/lib/starter-templates.ts']
    for (const d of dirs.filter(x => fs.existsSync(x))) {
      for (const f of fs.readdirSync(d, { recursive: true }) as string[]) {
        if (/\.(tsx?|json)$/.test(f) && !/\.test\./.test(f)) files.push(path.join(d, f))
      }
    }
    expect(files.length).toBeGreaterThan(30)
    const result = scanForExposedSecrets(Object.fromEntries(files.map(f => [f, { content: fs.readFileSync(f, 'utf8') }])))
    expect(result.findings).toEqual([])
  })
})

describe('every way code leaves the editor is checked', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

  it.each([
    ['src/app/api/publish/route.ts', "fetch(`https://preview-builder.wyberai.com/build`"],
    ['src/app/api/deploy/route.ts', null],
    ['src/app/api/export/route.ts', null],
    ['src/app/api/github/push/route.ts', "fetch('https://api.github.com/user/repos'"],
    ['src/app/api/github/route.ts', 'await pushFilesToGitHub('],
    ['src/app/api/snack/route.ts', "fetch('https://exp.host/"],
    ['src/app/api/mobile-bundle/route.ts', '.upload(path'],
    ['src/app/api/appetize/build/route.ts', 'appetize_build_snapshot: project.files'],
    ['src/app/api/mobile/build-apk/route.ts', "rpc('deduct_credits'"],
    ['src/app/api/mobile/build-ipa/route.ts', "rpc('deduct_credits'"],
    ['src/lib/rnw-preview/share-page.ts', 'await bundleRnApp(files)'],
  ])('%s scans first', (file, sends) => {
    const src = read(file)
    const scan = src.indexOf('scanForExposedSecrets(', src.indexOf('export '))
    expect(scan, 'no scan').toBeGreaterThan(0)
    if (sends && src.includes(sends)) expect(scan, 'scan comes after the code is sent').toBeLessThan(src.indexOf(sends))
  })

  it('the cached phone bundle is not offered before the check', () => {
    const src = read('src/app/api/mobile-bundle/route.ts')
    expect(src.indexOf('scanForExposedSecrets(files')).toBeLessThan(src.indexOf('project.mobile_bundle_url && project.mobile_bundled_at'))
  })

  it('a public mobile share page with a key shows nothing of it', async () => {
    const key = k('sk-', 'proj-', mix(48))
    const page = await mobileSharePage({ name: 'My app', files: { 'App.tsx': { content: `export const k = "${key}"` } } })
    expect(page.html).toContain('This preview is paused')
    expect(page.html).not.toContain(key)
    expect(page.html).not.toContain('OpenAI')
  })

  it('the message names what and where, and says to replace the key', () => {
    const msg = secretBlockedMessage('Push', [{ file: 'src/a.ts', name: 'OpenAI secret key' }])
    expect(msg).toContain('Push blocked')
    expect(msg).toContain('OpenAI secret key in src/a.ts')
    expect(msg).toContain('replace it with a new one')
  })
})
