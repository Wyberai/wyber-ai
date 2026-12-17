// Deploying a project into the person's OWN hosting account. Today that is Vercel: they give us an access token, we keep it encrypted,
// and a deploy uses it instead of ours. Nothing is hosted by us, nothing is charged, and the token only ever leaves the server to go to
// Vercel itself. Server only. Everything that talks to Vercel takes `fetchImpl` so it can be tested without a real account.

import { judgeRefusal } from './key-judge'
import { decrypt, encrypt } from './secrets-crypto'

export type HostId = 'vercel' | 'netlify'
export const HOSTS: Record<HostId, { label: string; tokenUrl: string; where: string }> = {
  netlify: { label: 'Netlify', tokenUrl: 'https://app.netlify.com/user/applications#personal-access-tokens', where: 'Netlify, User settings, Applications, Personal access tokens, New access token. Give it a short expiry you can renew.' },
  vercel: { label: 'Vercel', tokenUrl: 'https://vercel.com/account/tokens', where: 'Vercel, your account, Settings, Tokens, Create. Give it the scope you deploy to and a short expiry you can renew.' },
}

/** Netlify is switched on separately (NETLIFY_HOSTING=on) and is off by default, so nothing about it shows until then. */
export const netlifyEnabled = (): boolean => process.env.NETLIFY_HOSTING === 'on'
export const hostEnabled = (h: HostId): boolean => h !== 'netlify' || netlifyEnabled()

export const isHost = (v: unknown): v is HostId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(HOSTS, v)

export const tokenLooksRight = (token: string): boolean => /^[A-Za-z0-9_-]{20,200}$/.test(token)
export const teamIdLooksRight = (id: string): boolean => id === '' || /^team_[A-Za-z0-9]{10,60}$/.test(id)

/** A Vercel project name: lowercase letters, digits and hyphens, no leading or trailing hyphen, at most 52 characters. */
export function vercelProjectName(projectName: string | null | undefined, fallbackSeed: string): string {
  const base = String(projectName ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  const suffix = fallbackSeed.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'app'
  return `${base || 'wyber-app'}-${suffix}`.slice(0, 52).replace(/-+$/g, '')
}

export interface HostingCredential { token: string; teamId: string }

export const encodeCredential = (c: HostingCredential): string => encrypt(JSON.stringify({ v: 1, token: c.token, teamId: c.teamId }))
export function decodeCredential(stored: string): HostingCredential | null {
  try {
    const j = JSON.parse(decrypt(stored))
    return typeof j?.token === 'string' && j.token ? { token: j.token, teamId: typeof j.teamId === 'string' ? j.teamId : '' } : null
  } catch { return null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

export async function saveHosting(db: Db, userId: string, host: HostId, c: HostingCredential): Promise<boolean> {
  const { error } = await db.from('user_hosting').upsert(
    { user_id: userId, provider: host, token_encrypted: encodeCredential(c), hint: `…${c.token.slice(-4)}`, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,provider' },
  )
  return !error
}

export async function loadHosting(db: Db, userId: string, host: HostId): Promise<HostingCredential | null> {
  if (!userId) return null
  const { data } = await db.from('user_hosting').select('token_encrypted').eq('user_id', userId).eq('provider', host).maybeSingle()
  return data?.token_encrypted ? decodeCredential(data.token_encrypted) : null
}

export interface VercelAccount { status: 'yes' | 'no' | 'limited' | 'unknown'; username?: string; teams: Array<{ id: string; name: string }> }

/** Asks Vercel who the token belongs to (and which teams it can reach). Costs nothing and changes nothing. */
export async function checkVercel(token: string, teamId = '', fetchImpl: typeof fetch = fetch): Promise<VercelAccount> {
  const headers = { Authorization: `Bearer ${token}` }
  try {
    const me = await fetchImpl('https://api.vercel.com/v2/user', { headers, signal: AbortSignal.timeout(10_000), redirect: 'error' })
    if (!me.ok) return { status: judgeRefusal(me.status, await me.text().catch(() => '')), teams: [] }
    const user = await me.json().catch(() => ({}))
    let teams: Array<{ id: string; name: string }> = []
    try {
      const t = await fetchImpl('https://api.vercel.com/v2/teams?limit=20', { headers, signal: AbortSignal.timeout(10_000), redirect: 'error' })
      if (t.ok) teams = ((await t.json().catch(() => ({})))?.teams ?? []).map((x: { id: string; name?: string; slug?: string }) => ({ id: x.id, name: x.name || x.slug || x.id }))
    } catch { /* teams are only a convenience */ }
    if (teamId && !teams.some(t => t.id === teamId)) return { status: 'no', username: user?.user?.username, teams }
    return { status: 'yes', username: user?.user?.username, teams }
  } catch {
    return { status: 'unknown', teams: [] }
  }
}

export interface VercelDeployInput {
  token: string
  teamId?: string
  name: string
  files: Array<{ file: string; data: string; encoding: 'base64' }>
  projectSettings: Record<string, unknown>
  env?: Record<string, string>
}

export class HostingError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

/** Creates a production deployment in the person's account, then switches off Vercel's login wall so the app is public. */
export async function deployToVercel(i: VercelDeployInput, fetchImpl: typeof fetch = fetch): Promise<{ id: string; url: string }> {
  const team = i.teamId ? `?teamId=${encodeURIComponent(i.teamId)}` : ''
  const headers = { Authorization: `Bearer ${i.token}`, 'Content-Type': 'application/json' }
  const res = await fetchImpl(`https://api.vercel.com/v13/deployments${team}`, {
    method: 'POST', headers, redirect: 'error',
    body: JSON.stringify({ name: i.name, files: i.files, projectSettings: i.projectSettings, target: 'production', ...(i.env && Object.keys(i.env).length ? { env: i.env } : {}) }),
  })
  if (!res.ok) {
    let detail = ''
    try { const j = await res.json(); detail = String(j?.error?.message ?? j?.message ?? '') } catch { /* no detail */ }
    if (res.status === 401 || res.status === 403) throw new HostingError('Vercel did not accept your token. It may have expired or lost access. Save a new one in Settings.', 401)
    throw new HostingError(`Vercel could not start the deployment (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`, 502)
  }
  const d = await res.json()
  const url = `https://${d.url}`
  // New Vercel projects put a Vercel login in front of the app; an app for customers must be public. Best effort, like the platform deploy.
  try { await fetchImpl(`https://api.vercel.com/v9/projects/${encodeURIComponent(i.name)}${team}`, { method: 'PATCH', headers, body: JSON.stringify({ ssoProtection: null }), redirect: 'error' }) } catch { /* the deploy still works, behind a login */ }
  return { id: String(d.id ?? ''), url }
}

// ---- Netlify ---------------------------------------------------------------------------------------------------------------------------
// A Netlify deploy uploads a finished static site, so it is the same single page the editor preview builds (no server functions, no build step
// on their side). Their site is created once, by a name made from the project, and later deploys go to the same site.

export interface NetlifyAccount { status: 'yes' | 'no' | 'limited' | 'unknown'; name?: string }

export async function checkNetlify(token: string, fetchImpl: typeof fetch = fetch): Promise<NetlifyAccount> {
  try {
    const me = await fetchImpl('https://api.netlify.com/api/v1/user', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000), redirect: 'error' })
    if (!me.ok) return { status: judgeRefusal(me.status, await me.text().catch(() => '')) }
    const j = await me.json().catch(() => ({}))
    return { status: 'yes', name: j?.full_name || j?.email ? String(j.full_name || j.email) : undefined }
  } catch { return { status: 'unknown' } }
}

/** Netlify site names are global: lowercase letters, digits and hyphens. */
export const netlifySiteName = (projectName: string | null | undefined, seed: string): string => vercelProjectName(projectName, seed)

export async function deployToNetlify(i: { token: string; siteName: string; zip: Uint8Array }, fetchImpl: typeof fetch = fetch): Promise<{ id: string; url: string }> {
  const auth = { Authorization: `Bearer ${i.token}` }
  const fail = async (res: Response, what: string): Promise<never> => {
    let detail = ''
    try { const j = await res.json(); detail = String(j?.message ?? j?.error ?? '') } catch { /* no detail */ }
    if (res.status === 401 || res.status === 403) throw new HostingError('Netlify did not accept your token. It may have expired or lost access. Save a new one in Settings.', 401)
    throw new HostingError(`Netlify could not ${what} (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`, 502)
  }
  let siteRes = await fetchImpl('https://api.netlify.com/api/v1/sites', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: i.siteName }), redirect: 'error' })
  if (siteRes.status === 422) {
    // Already exists: ours from an earlier deploy, if this account can see it.
    siteRes = await fetchImpl(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(i.siteName)}.netlify.app`, { headers: auth, redirect: 'error' })
    if (siteRes.status === 404 || siteRes.status === 403) throw new HostingError('That site name is already used by another Netlify account. Rename the project and try again.', 409)
  }
  if (!siteRes.ok) return fail(siteRes, 'create the site')
  const site = await siteRes.json()
  const siteId = String(site.id ?? site.site_id ?? '')
  if (!siteId) throw new HostingError('Netlify did not return a site.', 502)
  const dep = await fetchImpl(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}/deploys`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/zip' }, body: i.zip as unknown as BodyInit, redirect: 'error' })
  if (!dep.ok) return fail(dep, 'start the deployment')
  const d = await dep.json()
  return { id: String(d.id ?? ''), url: String(site.ssl_url || site.url || `https://${i.siteName}.netlify.app`) }
}
