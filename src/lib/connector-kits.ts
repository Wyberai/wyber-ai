// One-click connectors: the same small, tested file every time, with no AI and no credits. Only services whose value is PUBLIC by design are here (it is
// meant to sit in the browser), so nothing secret is written into an app. The value is checked strictly before it goes anywhere near code.
import { fillOwnerWhatsApp } from './site-contact'

export interface Kit { id: string; name: string; does: string; label: string; placeholder: string; parse: (typed: string) => string | null; source: (value: string) => string }

const head = (what: string) => `// Added by WyberAi: ${what} Delete this file and its import to remove it. The value below is public by design.\n`
// Loads the service's own script once.
const loader = (src: string) => `const s = document.createElement('script')\ns.async = true\ns.src = ${src}\ndocument.head.appendChild(s)\n`

export const KITS: Kit[] = [
  {
    id: 'sentry', name: 'Sentry', does: 'Records errors your visitors hit.', label: 'Your DSN (Sentry: Project settings, Client keys)', placeholder: 'https://abc123@o111.ingest.sentry.io/222',
    parse: v => (/^https:\/\/[a-f0-9]{16,64}@[a-z0-9.-]+\.sentry\.io\/\d{1,20}$/i.test(v.trim()) ? v.trim() : null),
    source: dsn => head('sends errors to your Sentry project.')
      + `const DSN = ${JSON.stringify(dsn)}\nif (typeof window !== 'undefined') {\n  const w = window as any\n  w.sentryOnLoad = () => w.Sentry.init({ dsn: DSN })\n  ${loader("'https://js.sentry-cdn.com/' + new URL(DSN).username + '.min.js'").replace(/\n/g, '\n  ')}\n}\nexport {}\n`,
  },
  {
    id: 'google-analytics', name: 'Google Analytics', does: 'Counts visitors in your Google Analytics.', label: 'Measurement ID', placeholder: 'G-XXXXXXXXXX',
    parse: v => (/^G-[A-Z0-9]{6,16}$/i.test(v.trim()) ? v.trim().toUpperCase() : null),
    source: id => head('counts visitors in Google Analytics. Tell visitors in your privacy notice.')
      + `const ID = ${JSON.stringify(id)}\nif (typeof window !== 'undefined') {\n  const w = window as any\n  w.dataLayer = w.dataLayer || []\n  w.gtag = function () { w.dataLayer.push(arguments) }\n  w.gtag('js', new Date())\n  w.gtag('config', ID)\n  ${loader("'https://www.googletagmanager.com/gtag/js?id=' + ID").replace(/\n/g, '\n  ')}\n}\nexport {}\n`,
  },
  {
    id: 'posthog', name: 'PostHog', does: 'Product analytics: what people click and where they stop.', label: 'Project API key (starts phc_)', placeholder: 'phc_…',
    parse: v => (/^phc_[A-Za-z0-9]{20,80}$/.test(v.trim()) ? v.trim() : null),
    source: key => head('sends product analytics to PostHog (US cloud). Tell visitors in your privacy notice.')
      + `const KEY = ${JSON.stringify(key)}\nif (typeof window !== 'undefined') {\n  const w = window as any\n  const s = document.createElement('script')\n  s.async = true\n  s.src = 'https://us-assets.i.posthog.com/static/array.js'\n  s.onload = () => { if (w.posthog && w.posthog.init) w.posthog.init(KEY, { api_host: 'https://us.i.posthog.com' }) }\n  document.head.appendChild(s)\n}\nexport {}\n`,
  },
  {
    id: 'whatsapp-button', name: 'WhatsApp chat button', does: 'A button visitors tap to message you on WhatsApp.', label: 'Your number with country code', placeholder: '+91 98450 12345',
    parse: v => { const d = v.replace(/[\s()+-]/g, ''); return /^[1-9]\d{9,14}$/.test(d) ? d : null },
    source: number => head('puts a WhatsApp button in the corner of the app.')
      + `const NUMBER = ${JSON.stringify(number)}\nif (typeof document !== 'undefined' && !document.getElementById('wyber-whatsapp')) {\n  const a = document.createElement('a')\n  a.id = 'wyber-whatsapp'\n  a.href = 'https://wa.me/' + NUMBER\n  a.target = '_blank'\n  a.rel = 'noopener noreferrer'\n  a.textContent = 'WhatsApp'\n  a.setAttribute('aria-label', 'Message us on WhatsApp')\n  a.style.cssText = 'position:fixed;right:16px;bottom:80px;z-index:2147483000;background:#25D366;color:#06210f;font:700 14px/1 system-ui,sans-serif;padding:14px 18px;border-radius:999px;text-decoration:none;box-shadow:0 6px 20px rgba(0,0,0,.25)'\n  const add = () => document.body.appendChild(a)\n  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add)\n}\nexport {}\n`,
  },
]

type FileVal = { content?: string } | string
const text = (v: FileVal | undefined) => (typeof v === 'string' ? v : v?.content ?? '')
export const kitPath = (id: string) => `src/integrations/${id}.ts`
export const hasKit = (files: Record<string, FileVal>, id: string) => !!text(files[kitPath(id)])

export type KitResult = { ok: true; written: Record<string, string> } | { ok: false; reason: string }

/** The files to write: the connector, and one import at the top of the app. Nothing else changes. */
export function addKit(files: Record<string, FileVal>, id: string, typed: string): KitResult {
  const kit = KITS.find(k => k.id === id)
  if (!kit) return { ok: false, reason: 'Unknown connector.' }
  const value = kit.parse(typed)
  if (!value) return { ok: false, reason: `That does not look like a ${kit.name} value. Check it and paste it again.` }
  const app = ['src/App.tsx', 'src/App.jsx'].find(p => p in files)
  if (!app) return { ok: false, reason: 'One-click connectors work on web apps and websites (a project with src/App).' }
  if (/from ['"]react-native['"]/.test(text(files[app]))) return { ok: false, reason: 'This is a phone app. Use Crash reports and usage in Developer mode instead.' }
  // The same number also switches on the site's own enquiry form, if it was waiting for one.
  const written: Record<string, string> = { [kitPath(id)]: kit.source(value), ...(id === 'whatsapp-button' ? fillOwnerWhatsApp(files, value) : {}) }
  const line = `import './integrations/${id}';\n`
  if (!text(files[app]).includes(`./integrations/${id}`)) written[app] = line + text(files[app])
  return { ok: true, written }
}
