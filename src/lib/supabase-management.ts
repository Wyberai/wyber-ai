import { appUrl } from '@/lib/app-url'
/**
 * Supabase OAuth + Management API wrapper.
 *
 * Powers the one-click "Connect Supabase" flow: the customer authorizes via
 * Supabase OAuth, and we use the Management API (on their behalf, in THEIR org)
 * to list/create a project, read its anon key, and optionally run the app's SQL.
 * Data stays in the customer's Supabase account — we never host it.
 *
 * Docs: https://supabase.com/docs/reference/api / OAuth: https://api.supabase.com/v1/oauth
 */

const OAUTH_BASE = 'https://api.supabase.com/v1/oauth'
const MGMT_BASE = 'https://api.supabase.com/v1'

export interface OAuthTokens {
  access_token: string
  refresh_token: string
  expires_in: number // seconds
  token_type: string
}

export interface SupabaseProject {
  id: string // the project ref
  organization_id: string
  name: string
  region: string
  created_at: string
  status: string
}

export interface SupabaseOrg {
  id: string
  name: string
}


export function redirectUri(): string {
  return `${appUrl()}/api/connectors/supabase/callback`
}

export function authorizeUrl(state: string): string {
  const clientId = process.env.SUPABASE_OAUTH_CLIENT_ID
  if (!clientId) throw new Error('SUPABASE_OAUTH_CLIENT_ID is not set')
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    state,
  })
  return `${OAUTH_BASE}/authorize?${params.toString()}`
}

function basicAuthHeader(): string {
  const id = process.env.SUPABASE_OAUTH_CLIENT_ID
  const secret = process.env.SUPABASE_OAUTH_CLIENT_SECRET
  if (!id || !secret) throw new Error('Supabase OAuth client credentials are not set')
  return 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64')
}

/** Exchange an authorization code for tokens. */
export async function exchangeCode(code: string): Promise<OAuthTokens> {
  const res = await fetch(`${OAUTH_BASE}/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: basicAuthHeader(),
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
    }).toString(),
  })
  if (!res.ok) throw new Error(`Supabase token exchange failed: ${res.status} ${await res.text()}`)
  return res.json()
}

/** Refresh an expired access token. */
export async function refreshTokens(refreshToken: string): Promise<OAuthTokens> {
  const res = await fetch(`${OAUTH_BASE}/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: basicAuthHeader(),
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }).toString(),
  })
  if (!res.ok) throw new Error(`Supabase token refresh failed: ${res.status} ${await res.text()}`)
  return res.json()
}

/** A Supabase call that did not succeed. status is 0 when Supabase could not be reached or took too long. */
export class SupabaseApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

/** What to tell the person, in plain words, without the service's own text or anything about the key. */
export function supabaseMessage(e: unknown): string {
  const status = e instanceof SupabaseApiError ? e.status : -1
  if (status === 401 || status === 403) return 'Supabase did not accept the connection. It may have expired: press Connect with Supabase again.'
  if (status === 404) return 'Supabase could not find that project. It may have been deleted or paused: check your Supabase dashboard.'
  if (status === 429) return 'Supabase is busy right now. Wait a minute and try again.'
  if (status === 0 || status >= 500) return 'Supabase is not answering right now. Nothing was changed. Try again in a few minutes.'
  return 'Supabase did not accept that request. Nothing was changed.'
}

const MGMT_TIMEOUT_MS = 25_000

async function mgmt<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${MGMT_BASE}${path}`, {
      signal: AbortSignal.timeout(MGMT_TIMEOUT_MS),
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    })
  } catch {
    throw new SupabaseApiError(`Supabase Management API ${path} could not be reached`, 0)
  }
  if (!res.ok) throw new SupabaseApiError(`Supabase Management API ${path} failed: ${res.status} ${(await res.text().catch(() => '')).slice(0, 500)}`, res.status)
  return res.status === 204 ? (undefined as T) : res.json()
}

export function listOrganizations(token: string): Promise<SupabaseOrg[]> {
  return mgmt(token, '/organizations')
}

export function listProjects(token: string): Promise<SupabaseProject[]> {
  return mgmt(token, '/projects')
}

export function getProject(token: string, ref: string): Promise<SupabaseProject> {
  return mgmt(token, `/projects/${ref}`)
}

/** Create a new project in the user's org. Returns the new project (ref = id). */
export function createProject(token: string, body: {
  organization_id: string
  name: string
  db_pass: string
  region: string
  plan?: 'free' | 'pro'
}): Promise<SupabaseProject> {
  return mgmt(token, '/projects', { method: 'POST', body: JSON.stringify({ plan: 'free', ...body }) })
}

export interface ApiKey { name: string; api_key: string }
export function getApiKeys(token: string, ref: string): Promise<ApiKey[]> {
  return mgmt(token, `/projects/${ref}/api-keys`)
}

/** The public project URL for a ref. */
export function projectUrl(ref: string): string {
  return `https://${ref}.supabase.co`
}

/**
 * Update the Auth URL Configuration (Site URL + redirect allow-list) for a
 * project. Without this, Supabase keeps its default Site URL (localhost),
 * so every email-confirmation / magic-link / OAuth redirect in an app built
 * here points at localhost even after the app is deployed — signup breaks
 * for real users. Call this whenever a project gets a real live URL
 * (Vercel deploy, wyberai.com publish, custom domain).
 */
export function updateAuthConfig(token: string, ref: string, opts: { siteUrl: string; allowList: string[] }): Promise<unknown> {
  return mgmt(token, `/projects/${ref}/config/auth`, {
    method: 'PATCH',
    body: JSON.stringify({ site_url: opts.siteUrl, uri_allow_list: opts.allowList.join(',') }),
  })
}

export function getAuthConfig(token: string, ref: string): Promise<{ site_url?: string; uri_allow_list?: string }> {
  return mgmt(token, `/projects/${ref}/config/auth`)
}

/**
 * Restore a paused project. Supabase pauses FREE-tier projects after ~1 week
 * of inactivity — the #1 silent killer of published hobby apps ("my app worked
 * last week, now nothing loads"). Restore takes ~1 minute.
 */
export function restoreProject(token: string, ref: string): Promise<unknown> {
  return mgmt(token, `/projects/${ref}/restore`, { method: 'POST', body: JSON.stringify({}) })
}

/** Run SQL against the project's database (used for schema push). */
export function runSql(token: string, ref: string, query: string): Promise<unknown> {
  return mgmt(token, `/projects/${ref}/database/query`, {
    method: 'POST',
    body: JSON.stringify({ query }),
  })
}

/** List public-schema tables that have row-level security disabled. */
export async function listTablesWithoutRls(token: string, ref: string): Promise<string[]> {
  const rows = await runSql(
    token,
    ref,
    `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity = false;`
  ) as { relname: string }[]
  return Array.isArray(rows) ? rows.map(r => r.relname) : []
}

/**
 * Read-only check (no data is mutated): public-schema tables that have a
 * PERMISSIVE write policy open to the anon/public role with an effectively
 * unrestricted check — i.e. an anonymous visitor can INSERT/UPDATE/DELETE rows.
 * This is the write-side counterpart to the anon read probe; doing it via the
 * Management API avoids any destructive probe against the live table.
 */
export async function listAnonWritableTables(token: string, ref: string): Promise<string[]> {
  const rows = await runSql(
    token,
    ref,
    `select distinct p.tablename
     from pg_policies p
     where p.schemaname = 'public'
       and p.permissive = 'PERMISSIVE'
       and p.cmd in ('ALL','INSERT','UPDATE','DELETE')
       and (p.roles = '{public}' or 'anon' = any(p.roles) or 'public' = any(p.roles))
       and coalesce(btrim(p.with_check, '()'), 'true') in ('true','')
       and coalesce(btrim(p.qual, '()'), 'true') in ('true','');`
  ) as { tablename: string }[]
  return Array.isArray(rows) ? rows.map(r => r.tablename) : []
}

/** Saves private values the project's server functions can read. Needs the "Secrets: write" permission. */
export async function setProjectSecrets(token: string, ref: string, secrets: { name: string; value: string }[]): Promise<void> {
  if (secrets.some(x => x.name.startsWith('SUPABASE_'))) throw new Error('Secret names cannot start with SUPABASE_')
  const res = await fetch(`${MGMT_BASE}/projects/${ref}/secrets`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(secrets),
  })
  // The response body is not included: an error might repeat what was sent.
  if (!res.ok) throw new Error(`Supabase did not accept the secrets (${res.status})`)
}

/** Creates or replaces one server function from a single source file. Needs the "Edge Functions: write" permission. */
export async function deployEdgeFunction(token: string, ref: string, fn: { slug: string; source: string; verifyJwt: boolean }): Promise<void> {
  const form = new FormData()
  form.append('metadata', JSON.stringify({ name: fn.slug, entrypoint_path: 'index.ts', verify_jwt: fn.verifyJwt }))
  form.append('file', new Blob([fn.source], { type: 'application/typescript' }), 'index.ts')
  // No Content-Type header: fetch sets the multipart boundary itself.
  const res = await fetch(`${MGMT_BASE}/projects/${ref}/functions/deploy?slug=${encodeURIComponent(fn.slug)}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form })
  if (!res.ok) throw new Error(`Supabase could not install the function ${fn.slug} (${res.status})`)
}

/** The project's own log lines for the last day. Read only. */
export async function projectLogs(token: string, ref: string, sql: string): Promise<unknown[]> {
  const query = new URLSearchParams({ sql, iso_timestamp_start: new Date(Date.now() - 86_400_000).toISOString(), iso_timestamp_end: new Date().toISOString() })
  const res = await fetch(`${MGMT_BASE}/projects/${ref}/analytics/endpoints/logs?${query}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`Supabase would not give the logs (${res.status})`)
  const body = await res.json().catch(() => null)
  // A query Supabase cannot run still answers 200, with an error in place of the rows.
  if (!Array.isArray(body?.result)) throw new Error('Supabase would not give the logs')
  return body.result
}

/** Whether the project has point-in-time recovery on, or null when Supabase would not say. Read only. */
export async function getPitrEnabled(token: string, ref: string): Promise<boolean | null> {
  try {
    const r = await mgmt<{ pitr_enabled?: boolean }>(token, `/projects/${ref}/database/backups`)
    return typeof r?.pitr_enabled === 'boolean' ? r.pitr_enabled : null
  } catch { return null }
}
