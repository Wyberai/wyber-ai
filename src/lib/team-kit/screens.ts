// Adding the team and client screens to a project's files. Pure: no network, no model. The app's own screens are not rewritten: one line in the entry
// file puts a gate in front of the app, so #/team and #/portal show these pages and every other address shows the app as before.
import { BOOKING_CSS, CLIENT_TS, SHARED_TSX } from '../backend-kit/screens-source'
import { isPublicKey, type ProjectFile, type ProjectFiles } from '../backend-kit/screens'
import { ENTRIES } from '../backend-kit/gate'
import { GATE_TSX, PORTAL_TSX, TEAM_TSX } from './screens-source'
import { TEAM_SCHEMA_SQL, firstOwnerSql } from './schema'

export const TEAM_DIR = 'src/wyber-team/'
const IMPORT = "import TeamGate from './wyber-team/TeamGate';\n"
const GATED = '<TeamGate><App /></TeamGate>'

const text = (v: ProjectFile | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

/** The database address and public key the app already uses, read from its own code. Null when it has none. */
export function findConnection(files: ProjectFiles): { url: string; key: string } | null {
  const all = Object.entries(files).filter(([p]) => /\.(tsx?|jsx?|env[\w.]*)$/.test(p)).map(([, v]) => text(v)).join('\n')
  const url = /https:\/\/[a-z0-9]{15,40}\.supabase\.co/.exec(all)?.[0]
  const key = (all.match(/sb_publishable_[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? []).find(isPublicKey)
  return url && key ? { url, key } : null
}

/** A later change can rewrite the entry file and drop the link; while the screens are in the project it is put back at build time. */
export function restoreTeamGate<T extends Record<string, ProjectFile>>(files: T): T {
  if (!(TEAM_DIR + 'TeamGate.tsx' in files)) return files
  if (ENTRIES.some(p => text(files[p]).includes('wyber-team/TeamGate'))) return files
  const entry = ENTRIES.find(p => p in files)
  if (!entry) return files
  const source = text(files[entry])
  if ((source.match(/<App\s*\/>/g) ?? []).length !== 1) return files
  const next = IMPORT + source.replace(/<App\s*\/>/, GATED)
  const value = files[entry]
  return { ...files, [entry]: typeof value === 'string' ? next : { ...(value as object), content: next } }
}

export type TeamResult = { ok: true; written: Record<string, string> } | { ok: false; reason: string }

/** The files to write (path to content). Only what is new or changed is returned. */
export function teamKitFiles(files: ProjectFiles, name: string): TeamResult {
  const connection = findConnection(files)
  if (!connection) return { ok: false, reason: 'Connect your database first (More, then Save customer data) and let the app use it once. Nothing was changed.' }
  const app = ['src/App.tsx', 'src/App.jsx'].find(p => p in files)
  if (!app || /from ['"]react-native['"]/.test(text(files[app]))) return { ok: false, reason: 'These screens can only be added to a React web app (one with src/App).' }

  const written: Record<string, string> = {}
  const entry = ENTRIES.find(p => p in files)
  if (!entry) {
    // Apps from the builder often have no start file of their own (the preview supplies one), so one is written.
    written['src/main.tsx'] = "import ReactDOM from 'react-dom/client';\nimport App from './App';\n" + IMPORT + ('src/index.css' in files ? "import './index.css';\n" : '') + "\nReactDOM.createRoot(document.getElementById('root')!).render(\n  " + GATED + '\n);\n'
  } else {
    const source = text(files[entry])
    if (!source.includes('wyber-team/TeamGate')) {
      if ((source.match(/<App\s*\/>/g) ?? []).length !== 1) return { ok: false, reason: `Your app starts in an unusual way (${entry}), so the screens were not added. Nothing was changed.` }
      written[entry] = IMPORT + source.replace(/<App\s*\/>/, GATED)
    }
  }

  const config = '// Both values are public: the database rules decide what anyone may see or change.\n'
    + `export const SUPABASE_URL = ${JSON.stringify(connection.url)}\nexport const SUPABASE_KEY = ${JSON.stringify(connection.key)}\n`
    + `export const BUSINESS_NAME = ${JSON.stringify(name.trim().slice(0, 80) || 'us')}\n`
  written[TEAM_DIR + 'config.ts'] = config
  written[TEAM_DIR + 'client.ts'] = CLIENT_TS.replace('wyber-booking-auth', 'wyber-team-auth')
  written[TEAM_DIR + 'shared.tsx'] = SHARED_TSX
  written[TEAM_DIR + 'booking.css'] = BOOKING_CSS
  written[TEAM_DIR + 'TeamGate.tsx'] = GATE_TSX
  written[TEAM_DIR + 'TeamPage.tsx'] = TEAM_TSX
  written[TEAM_DIR + 'PortalPage.tsx'] = PORTAL_TSX
  written['supabase/team-crm.sql'] = TEAM_SCHEMA_SQL.trimStart()
  written['docs/TEAM-AND-CLIENTS.md'] = [
    '# Team, CRM and client portal', '',
    '1. In Supabase, open the SQL editor, paste all of `supabase/team-crm.sql` and run it.',
    '2. Keep "Confirm email" switched on (Supabase: Authentication, then Providers, then Email). Without it, anyone could claim to own any address.',
    '3. Publish the app. Open it with `#/team` at the end of the address and create your account with your email.',
    '4. Make yourself the owner, once, in the SQL editor (put your email in):', '', '```sql', firstOwnerSql('you@yourbusiness.com'), '```', '',
    '5. Staff create an account at `#/team`, then you add their email there. Clients sign in at `#/portal` with the email you saved for them.',
    '', 'Clients see only their own record, the notes you tick "let the client see this", and their own requests. They never see deals.',
  ].join('\n') + '\n'

  if ('package.json' in files) {
    try {
      const pkg = JSON.parse(text(files['package.json']))
      if (!pkg.dependencies?.['@supabase/supabase-js']) written['package.json'] = JSON.stringify({ ...pkg, dependencies: { ...(pkg.dependencies ?? {}), '@supabase/supabase-js': '^2.45.0' } }, null, 2) + '\n'
    } catch { /* an unreadable package.json is left alone */ }
  }
  return { ok: true, written }
}
