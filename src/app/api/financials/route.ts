export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient, createAdminClient } from '@/lib/supabase/server'
import { encrypt, decrypt } from '@/lib/secrets-crypto'
import { rateLimit } from '@/lib/rate-limit'
import { mayActOnProject } from '@/lib/project-access'
import { FIN_PROVIDERS, checkFinKey, fetchRazorpay, fetchRevenueCat, fetchStripe, finProviderOfUrl, type FinProviderId } from '@/lib/financials/providers'
import { fromOrders, fromSubs, type OrderRow, type SubRow } from '@/lib/financials/platform'
import { financialSummary } from '@/lib/financials/summary'
import type { Fetched } from '@/lib/financials/types'

// Money for a project: what came in, what did not, and what is coming. From our own checkout's records, and, when the person connects
// it, their own Stripe or Razorpay account (read requests only; a phone app can connect RevenueCat). Keys live encrypted in the closed
// connections table, never the secrets vault: that one is copied into every deployed app's environment.

const DAY = 86_400_000
const MAX_CONNECTIONS = 8
const SOURCES = ['platform', 'stripe', 'razorpay', 'revenuecat'] as const

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
async function caller() { const { data: { user } } = await (await createClient()).auth.getUser(); return user }
const providerInfo = FIN_PROVIDERS.map(p => ({ id: p.id, label: p.label, keyHint: p.keyHint, secretHint: p.secretHint ?? null, help: p.help }))

const SHAPES: Record<FinProviderId, { key: RegExp; secret?: RegExp; keyMsg: string; secretMsg?: string }> = {
  stripe: { key: /^(rk|sk)_(live|test)_[A-Za-z0-9]{10,200}$/, keyMsg: 'A Stripe key starts with rk_live_ (restricted) or sk_live_.' },
  razorpay: { key: /^rzp_(live|test)_[A-Za-z0-9]{6,40}$/, secret: /^[A-Za-z0-9]{10,60}$/, keyMsg: 'A Razorpay key ID starts with rzp_live_.', secretMsg: 'Paste the key secret that came with it.' },
  revenuecat: { key: /^sk_[A-Za-z0-9_-]{10,200}$/, secret: /^[A-Za-z0-9_-]{4,64}$/, keyMsg: 'A RevenueCat secret key starts with sk_.', secretMsg: 'Paste your RevenueCat project ID.' },
}

export async function GET(req: NextRequest) {
  const user = await caller()
  if (!user) return fail('Unauthorized', 401)
  const url = new URL(req.url)
  const projectId = url.searchParams.get('projectId') ?? ''
  const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return fail('Project not found', 404)
  if (!rateLimit(`fin-get:${user.id}`, 60, 600_000).allowed) return fail('Too many requests. Wait a few minutes.', 429)

  const db = createServiceClient()
  const { data: rows } = await db.from('user_mcp_connections').select('url, token_encrypted').eq('user_id', user.id)
  const connected = new Map<FinProviderId, string>()
  for (const r of rows ?? []) { const p = finProviderOfUrl(r.url); if (p && r.token_encrypted) { try { connected.set(p.id, decrypt(r.token_encrypted)) } catch { /* shown as not connected: save it again */ } } }

  const asked = url.searchParams.get('source') ?? ''
  const source = (SOURCES as readonly string[]).includes(asked) ? asked as typeof SOURCES[number] : connected.has('stripe') ? 'stripe' : connected.has('razorpay') ? 'razorpay' : 'platform'
  const since = Date.now() - 2 * days * DAY
  const sources = [
    { id: 'platform', label: 'WyberAi checkout', connected: true },
    ...FIN_PROVIDERS.map(p => ({ id: p.id, label: p.label, connected: connected.has(p.id) })),
  ]
  const base = { sources, providers: providerInfo, source, days }

  if (source === 'platform') {
    const orders = await admin.from('app_orders').select('id, item_name, amount, currency, status, created_at, paid_at').eq('project_id', projectId).gte('created_at', new Date(since).toISOString()).order('created_at', { ascending: false }).limit(5000)
    // The tables arrive with the checkout switch. Until then there is simply nothing to show.
    if (orders.error) return NextResponse.json({ ...base, summary: financialSummary({ payments: [], subs: [], days }), empty: true })
    const subs = await admin.from('app_subscriptions').select('id, status, amount, currency, billing, created_at, updated_at').eq('project_id', projectId).limit(2000)
    const payments = fromOrders((orders.data ?? []) as OrderRow[])
    return NextResponse.json({ ...base, summary: financialSummary({ payments, subs: fromSubs((subs.data ?? []) as SubRow[]), days, truncated: payments.length >= 5000 }), empty: payments.length === 0 })
  }

  const secret = connected.get(source)
  if (!secret) return NextResponse.json({ ...base, notConnected: true })
  try {
    if (source === 'revenuecat') {
      const sep = secret.indexOf(':')
      const got = await fetchRevenueCat(secret.slice(sep + 1), secret.slice(0, sep))
      return NextResponse.json({ ...base, metrics: got.metrics, error: got.error })
    }
    const got: Fetched = source === 'stripe' ? await fetchStripe(secret, since) : await (async () => { const sep = secret.indexOf(':'); return fetchRazorpay(secret.slice(0, sep), secret.slice(sep + 1), since) })()
    if (got.error) return NextResponse.json({ ...base, error: got.error })
    return NextResponse.json({ ...base, summary: financialSummary({ payments: got.payments, subs: got.subs, days, truncated: got.truncated }), empty: got.payments.length === 0 })
  } catch {
    return NextResponse.json({ ...base, error: 'Could not reach the payment service. Try again in a moment.' })
  }
}

export async function POST(req: NextRequest) {
  const user = await caller()
  if (!user) return fail('Unauthorized', 401)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const provider = FIN_PROVIDERS.find(p => p.id === String(body?.provider ?? ''))
  if (!provider) return fail('Pick one of the listed services.')
  const db = createServiceClient()
  const mine = await db.from('user_mcp_connections').select('id, url').eq('user_id', user.id)
  const existing = (mine.data ?? []).find(r => finProviderOfUrl(r.url)?.id === provider.id)

  if (body?.action === 'disconnect') {
    if (existing) await db.from('user_mcp_connections').delete().eq('id', existing.id).eq('user_id', user.id)
    return NextResponse.json({ ok: true })
  }
  if (body?.action !== 'connect') return fail('Unknown action')
  if (!rateLimit(`fin-connect:${user.id}`, 20, 600_000).allowed) return fail('Too many attempts. Wait a few minutes.', 429)

  const shape = SHAPES[provider.id]
  const key = String(body?.key ?? '').trim()
  const second = String(body?.secret ?? '').trim()
  if (!shape.key.test(key)) return fail(shape.keyMsg)
  if (shape.secret && !shape.secret.test(second)) return fail(shape.secretMsg ?? 'Check the second field.')
  if ((await checkFinKey(provider.id, key, second || undefined)) === 'no') return fail(`${provider.label} did not accept that key.`)

  let token: string
  try { token = encrypt(provider.id === 'razorpay' ? `${key}:${second}` : provider.id === 'revenuecat' ? `${second}:${key}` : key) } catch { return fail('Keys cannot be stored safely right now.', 500) }
  if (existing) {
    const { error } = await db.from('user_mcp_connections').update({ token_encrypted: token }).eq('id', existing.id).eq('user_id', user.id)
    return error ? fail('Could not save the key.', 500) : NextResponse.json({ ok: true })
  }
  if ((mine.data?.length ?? 0) >= MAX_CONNECTIONS) return fail(`You can keep up to ${MAX_CONNECTIONS} connections. Remove one first.`)
  const { error } = await db.from('user_mcp_connections').insert({ user_id: user.id, name: provider.label, url: provider.url, token_encrypted: token })
  return error ? fail('Could not save the key.', 500) : NextResponse.json({ ok: true })
}
