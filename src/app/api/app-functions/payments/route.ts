import { rateLimitDb } from '@/lib/rate-limit-db'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { decrypt, encrypt } from '@/lib/secrets-crypto'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { CONFIG_PATH, SECRET_NAMES, configFileContent, parseCheckout, readConfig } from '@/lib/app-functions/config'
import { checkKeys } from '@/lib/app-functions/providers'
import { createStripeWebhook } from '@/lib/app-functions/stripe-webhook'
import { parseInvoiceSettings, readInvoiceSettings } from '@/lib/app-functions/invoice'
import { CLIENT_PATH, clientSource } from '@/lib/app-functions/client-file'

// The owner connects payments for one project: the provider keys (checked with the provider first, then saved encrypted in their vault, never in the
// project), the price list (written to app-functions.json) and the small client file the app's screens call. GET shows the current state and the
// latest orders. Off unless NEXT_PUBLIC_APP_FUNCTIONS=on.
export const maxDuration = 60

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
const origin = () => (process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com').replace(/\/$/, '')

async function owned(projectId: string, userId: string) {
  const admin = await createAdminClient()
  const { data: project } = await admin.from('projects').select('id, user_id, files, project_type').eq('id', projectId).maybeSingle()
  // Only the project's owner: the keys are the owner's money, so a collaborator who can edit the app must not be able to replace them.
  if (!project || project.user_id !== userId) return null
  return { admin, project }
}

export async function GET(req: NextRequest) {
  if (!appFunctionsEnabled()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Unauthorized')
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const own = projectId ? await owned(projectId, user.id) : null
  if (!own) return refuse(404, 'Project not found')
  const cfg = readConfig(own.project.files as Record<string, { content?: string } | string>)
  if (!cfg.ok) return NextResponse.json({ connected: false })
  const names = [...SECRET_NAMES[cfg.checkout.provider].required, SECRET_NAMES[cfg.checkout.provider].webhook]
  const { data: saved } = await own.admin.from('user_secrets').select('name').eq('user_id', own.project.user_id).in('name', names)
  const have = new Set((saved ?? []).map((r: { name: string }) => r.name))
  const { data: orders, error: ordersFailed } = await own.admin.from('app_orders').select('id, item_name, quantity, amount, currency, status, email, created_at, paid_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(20)
  const { data: subscriptions, error: subscriptionsFailed } = await own.admin.from('app_subscriptions').select('id, item_name, billing, amount, currency, status, cancel_at_period_end, current_period_end, email').eq('project_id', projectId).order('created_at', { ascending: false }).limit(50)
  return NextResponse.json({
    subscriptions: subscriptions ?? [],
    ...(ordersFailed || subscriptionsFailed ? { problem: 'Your sales could not be read just now, so this list may be incomplete.' } : {}),
    invoice: readInvoiceSettings(own.project.files as Record<string, { content?: string }>),
    connected: true, provider: cfg.checkout.provider, mode: cfg.checkout.mode, currency: cfg.checkout.currency, items: cfg.checkout.items,
    keysSaved: SECRET_NAMES[cfg.checkout.provider].required.every(n => have.has(n)), webhookSecretSaved: have.has(SECRET_NAMES[cfg.checkout.provider].webhook),
    webhookUrl: `${origin()}/api/app-fn/webhook/${cfg.checkout.provider}/${projectId}`, orders: orders ?? [],
  })
}

export async function POST(req: NextRequest) {
  if (!appFunctionsEnabled()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Unauthorized')
  if (!(await rateLimitDb(`app-payments:${user.id}`, 20, 600_000)).allowed) return refuse(429, 'Too many attempts. Wait a few minutes.')
  const b = (await req.json().catch(() => null)) as { projectId?: string; provider?: string; mode?: string; currency?: string; items?: unknown; maxTotal?: number; secrets?: Record<string, string> } | null
  const projectId = String(b?.projectId ?? '')
  if (!projectId) return refuse(400, 'Missing project.')

  // Invoice details: left out keeps what is saved, an empty business name turns invoices off.
  const typedInvoice = (b as { invoice?: unknown } | null)?.invoice
  const invoiceSettings = typedInvoice === undefined ? undefined : parseInvoiceSettings(typedInvoice)
  if (typeof invoiceSettings === 'string') return refuse(400, invoiceSettings)
  const parsed = parseCheckout({ provider: b?.provider, mode: b?.mode, currency: b?.currency, items: b?.items, ...(b?.maxTotal !== undefined ? { maxTotal: b.maxTotal } : {}) })
  if (!parsed.ok) return refuse(400, parsed.error)
  const { checkout } = parsed
  const names = SECRET_NAMES[checkout.provider]

  const own = await owned(projectId, user.id)
  if (!own) return refuse(404, 'Project not found')
  const now = new Date().toISOString()
  const values: Record<string, string> = {}
  // Only what was typed is checked and saved. A key that is already in the owner's vault does not need typing again, so prices can be
  // changed, a webhook secret added, or a copy of a project reconnected without re-entering the keys.
  for (const n of [...names.required, names.webhook]) {
    const v = String(b?.secrets?.[n] ?? '').trim()
    if (!v) continue
    if (v.length > 2000 || /[\s\u0000-\u001f]/.test(v)) return refuse(400, `${n} does not look right.`)
    values[n] = v
  }
  const missing = names.required.filter(n => !values[n])
  if (missing.length) {
    const { data: have } = await own.admin.from('user_secrets').select('name').eq('user_id', own.project.user_id).in('name', missing)
    const haveNames = new Set((have ?? []).map((r: { name: string }) => r.name))
    const lacking = missing.filter(n => !haveNames.has(n))
    if (lacking.length) return refuse(400, lacking.length === names.required.length ? 'Add your payment keys first.' : `Add ${lacking.join(', ')}.`)
  }
  // Stripe's webhook is set up below with the owner's own key, so it is not asked for.
  if (checkout.provider !== 'stripe' && Object.values(checkout.items).some(i => i.billing) && !values[names.webhook]) {
    const { data: hookSaved } = await own.admin.from('user_secrets').select('name').eq('user_id', own.project.user_id).eq('name', names.webhook)
    if (!hookSaved?.length) return refuse(400, 'Subscriptions need the webhook secret: without it renewals and cancellations are never heard.')
  }
  // The provider is asked about the keys only when all of them were typed now.
  const check = missing.length ? 'yes' : await checkKeys(checkout.provider, values, undefined, checkout.mode ?? 'live')
  if (check === 'no') return refuse(400, `${checkout.provider === 'stripe' ? 'Stripe' : checkout.provider === 'dodo' ? 'Dodo Payments' : 'Razorpay'} did not accept those keys.`)
  if (check === 'unknown') return refuse(502, 'Could not check the keys with the payment provider. Try again.')

  const hook = `${origin()}/api/app-fn/webhook/${checkout.provider}/${projectId}`
  const recurring = Object.values(checkout.items).some(i => i.billing)
  let hookDone = false
  if (checkout.provider === 'stripe') {
    const { data: saved } = await own.admin.from('user_secrets').select('name, value_encrypted').eq('user_id', own.project.user_id).in('name', [...names.required, names.webhook])
    const stored = new Map(((saved ?? []) as { name: string; value_encrypted: string }[]).map(r => [r.name, r.value_encrypted]))
    hookDone = !!values[names.webhook] || stored.has(names.webhook)
    if (!hookDone) {
      const sealed = stored.get('PAY_STRIPE_SECRET_KEY')
      const key = values.PAY_STRIPE_SECRET_KEY || (sealed ? decrypt(sealed) : '')
      const secret = key ? await createStripeWebhook(key, hook) : null
      if (secret) { values[names.webhook] = secret; hookDone = true }
      else if (recurring) return refuse(400, 'Stripe did not let us set up the webhook that subscriptions need. Add it in Stripe, then paste its signing secret here.')
    }
  }

  // Keys go to the project owner's vault, which is where the gateway reads them from.
  for (const [name, value] of Object.entries(values)) {
    const { error } = await own.admin.from('user_secrets').upsert({ user_id: own.project.user_id, name, value_encrypted: encrypt(value), updated_at: now }, { onConflict: 'user_id,name' })
    if (error) return refuse(500, 'Could not save the keys safely.')
  }
  const files = { ...((own.project.files ?? {}) as Record<string, unknown>) }
  files[CONFIG_PATH] = { path: CONFIG_PATH, content: configFileContent(checkout, invoiceSettings === undefined ? readInvoiceSettings(files as Record<string, { content?: string }>) : invoiceSettings), language: 'json' }
  files[CLIENT_PATH] = { path: CLIENT_PATH, content: clientSource(projectId, origin(), checkout.provider), language: 'typescript' }
  const { error } = await own.admin.from('projects').update({ files, updated_at: now }).eq('id', projectId)
  if (error) return refuse(500, 'Could not add the files to the project.')

  const moreEvents = !recurring ? '' : checkout.provider === 'razorpay'
    ? 'Because you sell subscriptions, also tick every "subscription" event, and switch Subscriptions on in your Razorpay account.'
    : checkout.provider === 'dodo' ? 'Because you sell subscriptions, also tick every "subscription" event, and make each recurring item a subscription product in Dodo.' : ''
  const after = 'Then press "Add Buy buttons to my app" and publish.'
  return NextResponse.json({
    connected: true, provider: checkout.provider, written: [CONFIG_PATH, CLIENT_PATH], webhookUrl: hook, webhookDone: hookDone,
    files: { [CONFIG_PATH]: files[CONFIG_PATH], [CLIENT_PATH]: files[CLIENT_PATH] },
    next: checkout.provider === 'dodo'
      ? `In Dodo Payments (${checkout.mode} mode), add a webhook at the address below for payment.succeeded and payment.failed, using the same signing secret you pasted here. Each item must be a Dodo product with the same price. ${after}`
      : checkout.provider === 'stripe'
        ? hookDone ? `Your Stripe webhook is set up for you. ${after}` : `In Stripe, add a webhook at the address below for the checkout.session events, then paste its signing secret under "Change prices or keys". ${after}`
        : `One safety step in Razorpay: open Webhooks, add the address below, tick order.paid, choose a secret and paste the same secret under "Change prices or keys". ${after}`,
    subscriptionNote: moreEvents,
  })
}
