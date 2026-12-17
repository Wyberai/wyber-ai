// Adding the booking screens to a project's files, and taking them out again. Pure: no network, no model, no credits.
// The app's own screens are not rewritten. One line in the entry file puts a gate in front of the app: #/book and
// #/book/manage show the booking pages, and every other address shows the app as before.

import { ENTRIES, GATE_DIR as DIR, GATE_IMPORT as IMPORT, GATED } from './gate'
import { BOOKING_CSS, CLIENT_TS, CUSTOMER_TSX, GATE_TSX, OWNER_TSX, SHARED_TSX } from './screens-source'

export type ProjectFile = { path?: string; content?: string; language?: string } | string
export type ProjectFiles = Record<string, ProjectFile>

/** Marks an entry file this made, so that removing the screens removes it again. */
const MADE = '// Added with the booking screens.\n'

const text = (v: ProjectFile | undefined) => (typeof v === 'string' ? v : v?.content ?? '')
const file = (path: string, content: string) => ({ path, content, language: path.endsWith('.css') ? 'css' : path.endsWith('.json') ? 'json' : /\.jsx?$/.test(path) ? 'javascript' : 'typescript' })

export const hasBookingScreens = (files: ProjectFiles) => DIR + 'BookingGate.tsx' in files && ENTRIES.some(p => text(files[p]).includes('wyber-booking/BookingGate'))

/**
 * Only a key that is meant to be public may be written into an app: a "publishable" key, or an older key whose own
 * contents say it is the anonymous one. Anything else is refused, including keys this cannot read.
 */
export function isPublicKey(key: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) return true
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
  } catch { return false }
}

export type ScreensResult = { ok: true; files: ProjectFiles; changed: string[] } | { ok: false; reason: string }

export function addBookingScreens(files: ProjectFiles, connection: { url: string; key: string; name: string }): ScreensResult {
  const url = connection.url.trim().replace(/\/$/, '')
  if (!/^https:\/\/[a-z0-9]{15,40}\.supabase\.co$/.test(url)) return { ok: false, reason: 'That does not look like a Supabase project address.' }
  if (!isPublicKey(connection.key.trim())) return { ok: false, reason: 'The saved key is not a public Supabase key, so it was not put into your app.' }
  const app = ['src/App.tsx', 'src/App.jsx'].find(p => p in files)
  if (!app || /from ['"]react-native['"]/.test(text(files[app]))) return { ok: false, reason: 'Booking screens can only be added to a React web app (one with src/App).' }

  const next: ProjectFiles = { ...files }
  const entry = ENTRIES.find(p => p in files)
  if (!entry) {
    next['src/main.tsx'] = file('src/main.tsx', MADE + "import ReactDOM from 'react-dom/client';\nimport App from './App';\n" + IMPORT + "import './index.css';\n\nReactDOM.createRoot(document.getElementById('root')!).render(\n  " + GATED + '\n);\n')
    if (!('src/index.css' in next)) next['src/index.css'] = file('src/index.css', '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n')
  } else if (!text(files[entry]).includes('wyber-booking/BookingGate')) {
    const source = text(files[entry])
    if ((source.match(/<App\s*\/>/g) ?? []).length !== 1) return { ok: false, reason: `Your app starts in an unusual way (${entry}), so the screens were not added. Nothing was changed.` }
    next[entry] = file(entry, IMPORT + source.replace(/<App\s*\/>/, GATED))
  }

  const config = '// Both values are public: the database rules decide what anyone may see or change.\n'
    + `export const SUPABASE_URL = ${JSON.stringify(url)}\nexport const SUPABASE_KEY = ${JSON.stringify(connection.key.trim())}\n`
    + `export const BUSINESS_NAME = ${JSON.stringify(connection.name.trim().slice(0, 80) || 'us')}\n`
  const added: [string, string][] = [['config.ts', config], ['client.ts', CLIENT_TS], ['shared.tsx', SHARED_TSX], ['CustomerPage.tsx', CUSTOMER_TSX], ['OwnerPage.tsx', OWNER_TSX], ['BookingGate.tsx', GATE_TSX], ['booking.css', BOOKING_CSS]]
  for (const [name, content] of added) next[DIR + name] = file(DIR + name, content)

  if ('package.json' in next) {
    try {
      const pkg = JSON.parse(text(next['package.json']))
      if (!pkg.dependencies?.['@supabase/supabase-js']) next['package.json'] = file('package.json', JSON.stringify({ ...pkg, dependencies: { ...pkg.dependencies, '@supabase/supabase-js': '^2.45.0' } }, null, 2))
    } catch { return { ok: false, reason: 'package.json could not be read, so nothing was changed.' } }
  }

  return { ok: true, files: next, changed: Object.keys(next).filter(p => text(next[p]) !== text(files[p])) }
}

/** Takes the screens and the gate out again. Packages stay listed: other parts of the app may use them. */
export function removeBookingScreens(files: ProjectFiles): ProjectFiles {
  const next: ProjectFiles = {}
  for (const [path, value] of Object.entries(files)) {
    if (path.startsWith(DIR)) continue
    const source = text(value)
    if (ENTRIES.includes(path) && source.includes('wyber-booking/BookingGate')) {
      if (source.startsWith(MADE)) continue
      next[path] = file(path, source.replace(IMPORT, '').replace(/<BookingGate>\s*([\s\S]*?)\s*<\/BookingGate>/, '$1'))
    } else next[path] = value
  }
  return next
}
