// Where an app keeps its data, worked out from its files alone. Pure and small so the editor can use it as well as the
// Data readiness action. Five cases, from a real database with sign-in down to sample data typed into the code.
export type DataMode = 'database-with-login' | 'database-no-login' | 'insert-only' | 'browser-only' | 'in-memory'

type FileVal = { content?: string } | string | undefined
const text = (v: FileVal) => (typeof v === 'string' ? v : v?.content ?? '')
const CODE = /\.(tsx?|jsx?|mjs|vue|svelte)$/i
const NOISE = /(^|\/)(node_modules|dist|build|\.next|docs\/wyber)\/|\.(test|spec)\.[jt]sx?$/

export const SUPABASE_USED = /@supabase\/supabase-js|createClient\(\s*[^)]*supabase|\bsupabase\w*\s*\.\s*(from|auth)\b/
export const REAL_AUTH = /\.auth\s*\.\s*(signInWithPassword|signUp|signInWithOtp|signInWithOAuth|getSession|getUser|onAuthStateChange)\b/
const INSERT_ONLY = /\/api\/(cloud|public)\/[\w/-]*|\bpublic_[a-z][a-z0-9_]*/
// The platform's own local-first store (wyber-store, useCollection) and plain browser storage both stay on one device.
const BROWSER_STORE = /\b(localStorage|sessionStorage)\s*\.\s*setItem\(|\bindexedDB\b|\buse(Local|Session)Storage\b|wyber-store|\buseCollection\s*[(<]/
export const SEED_ARRAY = /useState(?:<[^>]*>)?\(\s*\[\s*\{[\s\S]{0,400}?\bid\s*:/

/** The project's code joined into one string (tests and generated noise left out). */
export function codeText(files: Record<string, FileVal>): string {
  return Object.entries(files || {}).filter(([p]) => CODE.test(p) && !NOISE.test(p)).map(([, v]) => text(v)).join('\n')
}

export function dataModeOf(all: string): DataMode {
  if (SUPABASE_USED.test(all)) return REAL_AUTH.test(all) ? 'database-with-login' : 'database-no-login'
  if (INSERT_ONLY.test(all) && /fetch\(|axios|\.post\(/.test(all)) return 'insert-only'
  if (BROWSER_STORE.test(all)) return 'browser-only'
  return 'in-memory'
}

const SIGN_IN = /\b(sign\s?in|sign\s?up|log\s?in|login|register|password)\b/i
const RECORDS = /\b(orders?|customers?|clients?|bookings?|appointments?|invoices?|leads?|members?|patients?|students?|tenants?|reservations?|tickets?|inventory)\b/i

/**
 * Does this app look like it needs data that outlives one browser: people signing in, or records of the kind a business
 * keeps. Used only to decide whether to offer a database after a build, so it errs toward staying quiet.
 */
export function looksLikeItNeedsSharedData(all: string): boolean {
  const hasForm = /<form\b|onSubmit=|type=["']password["']/.test(all)
  const hasList = SEED_ARRAY.test(all) || /\.map\(\s*\(?\s*\w+/.test(all)
  return (SIGN_IN.test(all) && /type=["']password["']|signIn|signUp|login/i.test(all)) || (RECORDS.test(all) && hasForm && hasList)
}

/** The offer shown after a build: only for an app whose data stays on one device or in memory, and that looks like it needs more. */
export function shouldOfferDatabase(files: Record<string, FileVal>, hasConnector: boolean): { offer: boolean; mode: DataMode } {
  if (hasConnector) return { offer: false, mode: 'database-with-login' }
  const all = codeText(files)
  if (!all.trim()) return { offer: false, mode: 'in-memory' }
  const mode = dataModeOf(all)
  return { offer: (mode === 'in-memory' || mode === 'browser-only') && looksLikeItNeedsSharedData(all), mode }
}
