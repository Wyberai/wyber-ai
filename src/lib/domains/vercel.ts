import { VERCEL_A_IP } from '@/lib/dns-records'

type Fetch = typeof fetch
export interface VercelResult { attached: boolean; verified: boolean; error?: string }

const tokenOf = (env: Record<string, string | undefined>) => env.WYBERAI_DOMAINS || env.VERCEL_TOKEN
const team = (env: Record<string, string | undefined>, first: boolean) => (env.VERCEL_TEAM_ID ? `${first ? '?' : '&'}teamId=${env.VERCEL_TEAM_ID}` : '')

/** Adds the domain (and www) to the Vercel project that serves published sites; Vercel issues the certificate once DNS points at it. */
export async function attachDomain(domain: string, env: Record<string, string | undefined> = process.env, f: Fetch = fetch): Promise<VercelResult> {
  const token = tokenOf(env)
  const project = env.VERCEL_PROJECT_ID
  if (!token || !project) return { attached: false, verified: false, error: 'Vercel is not configured' }
  let verified = false
  for (const name of [domain, `www.${domain}`]) {
    let res: Response
    try {
      res = await f(`https://api.vercel.com/v10/projects/${project}/domains${team(env, true)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name }), signal: AbortSignal.timeout(15_000),
      })
    } catch {
      return { attached: false, verified: false, error: 'Our hosting service did not answer. Nothing was changed. Try again in a few minutes.' }
    }
    const j = (await res.json().catch(() => ({}))) as { verified?: boolean; error?: { code?: string; message?: string } }
    // "Already added" on our project is fine. "Already used by another account or project" is not: it will never work for this customer.
    const takenByOthers = /another|other (account|team|project)|different (account|team|project)/i.test(j.error?.message ?? '')
    if (!res.ok && (takenByOthers || (j.error?.code !== 'domain_already_in_use' && !/already/i.test(j.error?.message ?? '')))) {
      return { attached: false, verified: false, error: res.status === 401 || res.status === 403 ? 'We could not add the domain on our side. We have been told, and it will be fixed. Try again later.' : res.status >= 500 ? 'Our hosting service is not answering. Nothing was changed. Try again in a few minutes.' : (j.error?.message ?? `Vercel ${res.status}`) }
    }
    if (name === domain) verified = Boolean(j.verified)
  }
  return { attached: true, verified }
}

export type ConnectionStatus = 'dns_pending' | 'certificate_pending' | 'live' | 'needs_attention'

/** DNS first (does the domain resolve to our address?), then the project's own view of it. */
export async function connectionStatus(domain: string, env: Record<string, string | undefined> = process.env, f: Fetch = fetch): Promise<ConnectionStatus> {
  try {
    const r = await f(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(10_000) })
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] }
    if (!(j.Answer ?? []).some(a => a.type === 1 && a.data === VERCEL_A_IP)) return 'dns_pending'
    const token = tokenOf(env), project = env.VERCEL_PROJECT_ID
    if (!token || !project) return 'certificate_pending'
    const v = await f(`https://api.vercel.com/v9/projects/${project}/domains/${encodeURIComponent(domain)}${team(env, true)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) })
    // Our own token being refused, or Vercel being down, is not the customer's DNS and not a certificate that is still on its way.
    if (v.status === 401 || v.status === 403) return 'needs_attention'
    if (!v.ok) return 'certificate_pending'
    const vj = (await v.json()) as { verified?: boolean }
    if (!vj.verified) return 'certificate_pending'
    const probe = await f(`https://${domain}`, { method: 'HEAD', redirect: 'manual' }).catch(() => null)
    return probe && probe.status < 500 ? 'live' : 'certificate_pending'
  } catch {
    return 'dns_pending'
  }
}
