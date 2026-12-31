// Adding sign-in and saved data to a project's files, and taking it out again. Pure: no network, no model, no credits.
// The app's own screens are not rewritten: one wrapper goes around the app, so it works for websites, web apps, SaaS products and phone apps.
import { ENTRIES } from '../backend-kit/gate'
import { isPublicKey, type ProjectFile, type ProjectFiles } from '../backend-kit/screens'
import { LOGIN_DIR, LOGIN_GATED, LOGIN_IMPORT } from './gate'
import { LOGIN_SQL } from './schema'
import { CORE_TS, NATIVE_GATE_TSX, WEB_CSS, WEB_GATE_TSX } from './source'
import { cleanExtras, extraCore, extraGate, extrasIn, hasExtras, type Extras } from './extras'

export const PHONE_DIR = 'wyber-login/'
const PHONE_IMPORT = "import LoginGate from './wyber-login/LoginGate';\n"
const PHONE_MARK = '\n// Sign-in added by WyberAi: the app opens only after sign-in.\n'
/** Marks a start file this made, so removing sign-in removes it again. */
const MADE = '// Added with sign-in.\n'

/** 'all': nothing opens without signing in. 'button': visitors see the app and may sign in. 'auto' picks by the kind of project. */
export type LockMode = 'auto' | 'all' | 'button'

const text = (v: ProjectFile | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

export const PROVIDERS = ['google', 'apple', 'azure'] as const

export type LoginInput = { url: string; key: string; name: string; projectType?: string; mode?: LockMode; providers?: string[]; extras?: Extras }
export type LoginResult = { ok: true; written: Record<string, string>; phone: boolean; lock: string | false } | { ok: false; reason: string }

const isPhone = (files: ProjectFiles, projectType?: string) => projectType === 'mobile' || ('App.tsx' in files && /from ['"]react-native['"]/.test(text(files['App.tsx'])))

// "In your app" means the app really starts through it. A later rebuild can leave the files behind, unused.
export const hasLogin = (files: ProjectFiles) =>
  (LOGIN_DIR + 'LoginGate.tsx' in files || PHONE_DIR + 'LoginGate.tsx' in files)
  && [...ENTRIES, 'App.tsx'].some(p => text(files[p]).includes('wyber-login/LoginGate'))

/** The app's own code signs people in already (not counting the added login). A second one would ask them twice. */
export const ownSignIn = (files: ProjectFiles) => Object.entries(files).some(([path, v]) =>
  /\.(tsx?|jsx?)$/.test(path) && !/(^|\/)wyber-login\//.test(path) && /\.auth\s*\.\s*(signInWithPassword|signUp|signInWithOtp|signInWithOAuth)\b/.test(text(v)))

/** Which part of a web app needs sign-in. A product with its own website keeps the website open and locks only the product. */
export function lockFor(files: ProjectFiles, projectType: string | undefined, mode: LockMode = 'auto'): string | false {
  const app = text(files['src/App.tsx'] ?? files['src/App.jsx'])
  const productPart = /startsWith\(['"]#\/app['"]\)/.test(app)
  if (mode === 'button') return false
  if (productPart) return '#/app'
  if (mode === 'all') return 'all'
  return projectType === 'website' || projectType === 'landing' || 'src/owner-details.ts' in files ? false : 'all'
}

const configFile = (input: LoginInput, url: string, lock: string | false) =>
  '// Both values are public: the database rules decide what anyone may see or change.\n'
  + `export const SUPABASE_URL = ${JSON.stringify(url)}\nexport const SUPABASE_KEY = ${JSON.stringify(input.key.trim())}\n`
  + `export const APP_NAME = ${JSON.stringify(input.name.trim().slice(0, 80) || 'Welcome')}\n`
  + `// 'all' locks the whole app, an address like '#/app' locks that part, false lets visitors in and offers sign-in.\n`
  + `export const LOCK: string | false = ${JSON.stringify(lock)}\n`
  + `// Extra sign-in buttons: 'google', 'apple', 'azure' (Microsoft). Each must also be switched on in your database's Authentication settings.\n`
  + `export const PROVIDERS: string[] = ${JSON.stringify((input.providers ?? []).filter(p => (PROVIDERS as readonly string[]).includes(p)))}\n`

/** What the app already offers, so updating it does not take a button away. */
const providersIn = (files: ProjectFiles): string[] => {
  try { return JSON.parse(/export const PROVIDERS: string\[\] = (\[[^\]\n]*\])/.exec(text(files[LOGIN_DIR + 'config.ts']))?.[1] ?? '[]') } catch { return [] }
}

const guide = (phone: boolean, dir: string) => [
  '# Login and database', '',
  'Your app has sign-up, sign-in and sign-out, and saves each person\'s data in your own Supabase project.', '',
  '## Set up once',
  '1. In Supabase, open the SQL editor, paste all of `supabase/login.sql` and run it. (WyberAi does this for you if you connected with the Supabase button.)',
  '2. Supabase sends a confirmation email when someone signs up. Its built-in sender only writes to your own Supabase team, so add your own email sender (Authentication, then SMTP) or switch Confirm email off. The Site URL under URL Configuration should be your published address.',
  '3. Keep "Confirm email" switched on for a real business. Switch it off only for testing.', '',
  '## What it does',
  '- Each signed-in person has a private copy of the app\'s data. It follows them to other devices.',
  '- People cannot see each other\'s data. The database rules enforce that.',
  '- Data shared by a whole team or all visitors is not covered by this. Ask the chat to wire those parts to the database.',
  '- Forgotten passwords: reset them from your Supabase dashboard (Authentication, then Users).',
  phone ? '- The phone app opens only after sign-in.' : '- Change `LOCK` in `' + dir + 'config.ts` to choose which part needs sign-in.',
].join('\n') + '\n'

const CODE_FORM = String.raw`function SignInForm() {
  const [sent, setSent] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMessage('')
    const res = sent ? await cloud.useCode(email, code) : await cloud.sendCode(email)
    setBusy(false)
    if (!res.ok) setMessage(res.message)
    else if (!sent) setSent(true)
  }
  return (
    <form className="wl-card" onSubmit={submit}>
      <h1>Staff sign in</h1>
      <p className="wl-quiet">{APP_NAME}</p>
      {sent
        ? <><p className="wl-quiet">If {email} has been added to this app, a six digit code is on its way.</p>
            <label>Code<input key="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus value={code} onChange={e => setCode(e.target.value)} /></label></>
        : <label>Email<input key="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
      {message ? <p role="alert" className="wl-bad">{message}</p> : null}
      <button type="submit" className="wl-primary" disabled={busy}>{busy ? 'One moment…' : sent ? 'Sign in' : 'Email me a code'}</button>
      {sent ? <button type="button" className="wl-link" onClick={() => { setSent(false); setCode(''); setMessage('') }}>Use another email</button> : null}
    </form>
  )
}

`

/** The web sign-in screen with the code form in place of the password form. */
export const codeGate = (): string => {
  const from = WEB_GATE_TSX.indexOf('function SignInForm()')
  const to = WEB_GATE_TSX.indexOf('function Account()')
  return WEB_GATE_TSX.slice(0, from) + CODE_FORM + WEB_GATE_TSX.slice(to)
}

/** The same kit pointed at the database WyberAi hosts (lib/app-cloud): one shared set of records for the owner and the people they add. Web only. */
export function appCloudKitFiles(files: ProjectFiles, input: { url: string; key: string; name: string; projectType?: string }): LoginResult {
  if (isPhone(files, input.projectType)) return { ok: false, reason: 'The built-in database works with web apps only for now. Nothing was changed.' }
  if (ownSignIn(files)) return { ok: false, reason: 'This app already has its own sign-in. Adding another would make people sign in twice. Nothing was changed.' }
  const lock = lockFor(files, input.projectType)
  const built = webKit(files, { ...input, mode: 'auto' }, input.url, lock)
  if (!built.ok) return built
  delete built.written['supabase/login.sql']
  built.written[LOGIN_DIR + 'LoginGate.tsx'] = codeGate()
  built.written['docs/LOGIN.md'] = '# Built-in database\n\nYou and the people you add sign in with a code sent to their email, and everyone sees the same records. Add people in the editor, under Business.\n\nVisitors who are not signed in keep what they type on their own device only.\n'
  return built
}

export function loginKitFiles(files: ProjectFiles, input: LoginInput): LoginResult {
  const url = input.url.trim().replace(/\/$/, '')
  if (!/^https:\/\/[a-z0-9]{15,40}\.supabase\.co$/.test(url)) return { ok: false, reason: 'That does not look like a Supabase project address.' }
  if (!isPublicKey(input.key.trim())) return { ok: false, reason: 'The saved key is not a public Supabase key, so it was not put into your app. Use the "anon" or "publishable" key.' }
  if (ownSignIn(files)) return { ok: false, reason: 'This app already has its own sign-in. Adding another would make people sign in twice. Nothing was changed.' }
  const written: Record<string, string> = {}

  if (isPhone(files, input.projectType)) {
    const app = text(files['App.tsx'])
    if (!app) return { ok: false, reason: 'This phone app has no App.tsx, so sign-in was not added. Nothing was changed.' }
    if ('lib/cloud.ts' in files) return { ok: false, reason: 'This phone app already has its own sign-in. Nothing was changed.' }
    if (!app.includes('wyber-login/LoginGate')) {
      const named = /export\s+default\s+function\s+([A-Z]\w*)/.exec(app) ?? /export\s+default\s+([A-Z]\w*)\s*;?[ \t]*$/m.exec(app)
      if (!named) return { ok: false, reason: 'Your app starts in an unusual way, so sign-in was not added. Nothing was changed.' }
      const name = named[1]
      const body = named[0].includes('function') ? app.replace(named[0], `function ${name}`) : app.replace(named[0], '')
      written['App.tsx'] = PHONE_IMPORT + body.replace(/\s*$/, '\n') + PHONE_MARK + `export default function SignedInApp() {\n  return <LoginGate><${name} /></LoginGate>\n}\n`
    }
    written[PHONE_DIR + 'config.ts'] = configFile(input, url, 'all')
    written[PHONE_DIR + 'core.ts'] = CORE_TS
    written[PHONE_DIR + 'LoginGate.tsx'] = NATIVE_GATE_TSX
    written['supabase/login.sql'] = LOGIN_SQL
    written['docs/LOGIN.md'] = guide(true, PHONE_DIR)
    if ('package.json' in files) {
      try {
        const pkg = JSON.parse(text(files['package.json']))
        if (!pkg.dependencies?.['@react-native-async-storage/async-storage']) written['package.json'] = JSON.stringify({ ...pkg, dependencies: { ...(pkg.dependencies ?? {}), '@react-native-async-storage/async-storage': '2.2.0' } }, null, 2) + '\n'
      } catch { /* an unreadable package.json is left alone */ }
    }
    return { ok: true, written, phone: true, lock: 'all' }
  }

  return webKit(files, input, url, lockFor(files, input.projectType, input.mode))
}

function webKit(files: ProjectFiles, input: LoginInput, url: string, lock: string | false): LoginResult {
  const written: Record<string, string> = {}
  if (!['src/App.tsx', 'src/App.jsx'].some(p => p in files)) return { ok: false, reason: 'Sign-in can be added once your app is built (it needs src/App). Nothing was changed.' }
  const entry = ENTRIES.find(p => p in files)
  if (!entry) {
    written['src/main.tsx'] = MADE + "import ReactDOM from 'react-dom/client';\n" + LOGIN_IMPORT + "import App from './App';\n" + ('src/index.css' in files ? "import './index.css';\n" : '') + "\nReactDOM.createRoot(document.getElementById('root')!).render(\n  " + LOGIN_GATED + '\n);\n'
  } else {
    const source = text(files[entry])
    if (!source.includes('wyber-login/LoginGate')) {
      if ((source.match(/<App\s*\/>/g) ?? []).length !== 1) return { ok: false, reason: `Your app starts in an unusual way (${entry}), so sign-in was not added. Nothing was changed.` }
      // First among the imports, so it is already watching when the app's own code first saves something.
      written[entry] = LOGIN_IMPORT + source.replace(/<App\s*\/>/, LOGIN_GATED)
    }
  }
  // The built-in database signs in by emailed code only, so the extras are for Supabase.
  const extras = /\.supabase\.co$/.test(url) ? (input.extras ? cleanExtras(input.extras) : extrasIn(text(files[LOGIN_DIR + 'config.ts']))) : {}
  const more = hasExtras(extras)
  written[LOGIN_DIR + 'config.ts'] = configFile({ ...input, providers: input.providers ?? providersIn(files) }, url, lock) + (more ? `export const EXTRAS = ${JSON.stringify(extras)}\n` : '')
  written[LOGIN_DIR + 'core.ts'] = more ? extraCore(CORE_TS) : CORE_TS
  written[LOGIN_DIR + 'LoginGate.tsx'] = more ? extraGate(WEB_GATE_TSX) : WEB_GATE_TSX
  written[LOGIN_DIR + 'login.css'] = WEB_CSS
  written['supabase/login.sql'] = LOGIN_SQL
  written['docs/LOGIN.md'] = guide(false, LOGIN_DIR)
  return { ok: true, written, phone: false, lock }
}

/** Takes sign-in out again. Data already in the database stays there. */
export function removeLoginKit(files: ProjectFiles): { written: Record<string, string>; deleted: string[] } {
  const written: Record<string, string> = {}
  const deleted = Object.keys(files).filter(p => p.startsWith(LOGIN_DIR) || p.startsWith(PHONE_DIR) || p === 'supabase/login.sql' || p === 'docs/LOGIN.md')
  for (const entry of ENTRIES) {
    const source = text(files[entry])
    if (!source.includes('wyber-login/LoginGate')) continue
    if (source.startsWith(MADE)) deleted.push(entry)
    else written[entry] = source.replace(LOGIN_IMPORT, '').replace(/<LoginGate>\s*([\s\S]*?)\s*<\/LoginGate>/, '$1')
  }
  const app = text(files['App.tsx'])
  if (app.includes(PHONE_MARK)) {
    const name = /<LoginGate><(\w+) \/><\/LoginGate>/.exec(app)?.[1]
    if (name) written['App.tsx'] = app.slice(0, app.indexOf(PHONE_MARK)).replace(PHONE_IMPORT, '').replace(/\s*$/, '\n') + `export default ${name}\n`
  }
  return { written, deleted }
}
