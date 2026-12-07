// One-touch crash reports for phone apps: a small file added to the app sends its code errors into the same alerts published web apps already use
// (email to the owner, a "Fix it" banner in the editor). No third-party account. It catches errors in the app's JavaScript; a crash inside native
// code ends the app before anything can be sent.
import { internalSecret, signParams, verifyParams } from './internal-auth'

export const crashKey = (projectId: string) => (internalSecret() ? signParams({ projectId, use: 'crash-reports' }) : null)
export const validCrashKey = (projectId: string, key: string) => !!internalSecret() && verifyParams({ projectId, use: 'crash-reports' }, key)

const ENTRIES = ['App.tsx', 'App.js', 'App.jsx', 'src/App.tsx', 'src/App.js']
const MARK = 'const PROJECT_ID: string = '
export const CRASH_DETACHED = 'DETACHED_NOT_CONNECTED'

type FileVal = { content?: string; [k: string]: unknown } | string
const text = (v: FileVal | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

export function reporterSource(projectId: string, key: string, appUrl: string): string {
  return `// Added by WyberAi: sends this app's code errors to your WyberAi alerts. Delete this file and its import to stop.
const ENDPOINT = ${JSON.stringify(appUrl.replace(/\/$/, '') + '/api/app-errors')}
${MARK}${JSON.stringify(projectId)}
const KEY: string = ${JSON.stringify(key)}
const USAGE = ENDPOINT.replace('/api/app-errors', '/api/analytics/track')

const sent = new Set<string>()
// A new number each time the app is opened. No device or person is identified.
const SESSION = 'phone-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
let screens = 0

/** Count a screen being shown. Call it when your app changes screen, for example trackScreen('Orders'). */
export function trackScreen(name: string): void {
  try {
    if (PROJECT_ID === ${JSON.stringify(CRASH_DETACHED)} || screens >= 200) return
    screens++
    fetch(USAGE, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ projectId: PROJECT_ID, sessionId: SESSION, path: '/' + String(name).slice(0, 80) }) }).catch(() => {})
  } catch {
    // Counting must never break the app.
  }
}

export function reportError(error: unknown, where = 'app'): void {
  try {
    if (PROJECT_ID === ${JSON.stringify(CRASH_DETACHED)}) return
    const e = error as { message?: string; stack?: string }
    const message = String(e?.message ?? error).slice(0, 500)
    // The same error is sent once per run, and no more than ten different ones.
    if (!message || sent.has(message) || sent.size >= 10) return
    sent.add(message)
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ projectId: PROJECT_ID, key: KEY, message, stack: String(e?.stack ?? '').slice(0, 2000), path: 'phone app: ' + where }),
    }).catch(() => {})
  } catch {
    // Reporting must never be the thing that breaks the app.
  }
}

const g = globalThis as any
if (g.ErrorUtils && typeof g.ErrorUtils.setGlobalHandler === 'function') {
  const previous = g.ErrorUtils.getGlobalHandler ? g.ErrorUtils.getGlobalHandler() : null
  g.ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    reportError(error, isFatal ? 'crash' : 'error')
    if (previous) previous(error, isFatal)
  })
} else if (typeof g.addEventListener === 'function') {
  g.addEventListener('error', (e: any) => reportError(e?.error ?? e?.message, 'preview'))
  g.addEventListener('unhandledrejection', (e: any) => reportError(e?.reason, 'preview'))
}

// One count each time the app is opened on a phone (not in the editor preview, which is you).
if (g.ErrorUtils) trackScreen('opened')
`
}

export type CrashInstall = { ok: true; written: Record<string, string> } | { ok: false; reason: string }

export function installCrashReports(files: Record<string, FileVal>, projectId: string, key: string, appUrl: string): CrashInstall {
  const entry = ENTRIES.find(p => p in files)
  if (!entry) return { ok: false, reason: 'This app has no App file, so crash reports were not added.' }
  const inSrc = entry.startsWith('src/')
  const path = 'src/crash-reports.ts'
  const specifier = inSrc ? './crash-reports' : './src/crash-reports'
  const written: Record<string, string> = { [path]: reporterSource(projectId, key, appUrl) }
  const source = text(files[entry])
  if (!source.includes(specifier)) written[entry] = `import '${specifier}';\n${source}`
  return { ok: true, written }
}

export const hasCrashReports = (files: Record<string, FileVal>) => text(files['src/crash-reports.ts']).includes('/api/app-errors')

/** A copy of a project must not report into the original owner's alerts. */
export function detachCrashReports<T extends Record<string, unknown>>(files: T): T {
  const f = files?.['src/crash-reports.ts'] as FileVal | undefined
  const src = text(f)
  if (!src.includes(MARK)) return files
  const next = src.replace(/const PROJECT_ID: string = [^\n]*/, MARK + JSON.stringify(CRASH_DETACHED)).replace(/const KEY: string = [^\n]*/, "const KEY: string = ''")
  return { ...files, 'src/crash-reports.ts': typeof f === 'string' ? next : { ...(f as object), content: next } }
}
