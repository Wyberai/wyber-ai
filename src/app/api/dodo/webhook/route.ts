import { afterAnswer } from '@/lib/after-answer'
import { markHolidayPaid } from '@/lib/offers/holiday-server'
import { NextRequest, NextResponse } from 'next/server'
import { alertFounder } from '@/lib/ops/alert'
import { createClient } from '@supabase/supabase-js'
import {
  sendUpgradeConfirmEmail,
  sendRenewalEmail,
  sendCancellationEmail,
  sendTopupEmail,
  sendPaymentFailedEmail,
  sendRefundEmail,
  sendAdminPaymentAlert,
} from '@/lib/email'
import { sendMetaEvent } from '@/lib/meta-capi'
import { PLAN_VALUE, PLAN_VALUE_INR } from '@/lib/pricing-values'
import { templateFilesToProjectFiles } from '@/lib/template-to-project'
import { accrueAffiliateCommission, reverseAffiliateCommissionForPayment } from '@/lib/affiliate'
import { rewardReferrerOnFirstPayment } from '@/lib/referral'
import { PLAN_FACTS, TOPUP_PACKS, LARGE_PLAN_CREDITS } from '@/lib/plans'

// A domain purchase makes about ten calls (registrar, DNS, hosting) and sends an email. The default limit can cut that off
// halfway, so this handler is given a minute. If it is ever cut off anyway, the sweep (/api/cron/domain-sweep) resumes it.
export const maxDuration = 60

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

// Credits cut ~5x (200/600/1200 -> 40/100/200) from the original amounts,
// price unchanged. Confirmed live: a topup's per-credit cost was ~5x cheaper
// than Spark's own per-credit rate (INR ₹1.99/credit vs Spark's ₹9.98), so a
// one-time ₹399 topup was flatly a better deal than paying for the
// subscription it's supposed to complement — a real customer bought one
// instead of renewing Spark. Cutting credits (not raising Dodo's price) so
// this ships without touching the Dodo product catalog again; new rate is
// ~₹9.98-9.99/credit, matching Spark exactly.
const TOPUPS: Record<string, number> = {
  [process.env.DODO_TOPUP_200      || 'TOPUP_UNSET1']: TOPUP_PACKS[0].credits,
  [process.env.DODO_TOPUP_600      || 'TOPUP_UNSET2']: TOPUP_PACKS[1].credits,
  [process.env.DODO_TOPUP_2000     || 'TOPUP_UNSET3']: TOPUP_PACKS[2].credits,
  // India (INR) top-ups — same credit packs, separate INR-priced products.
  [process.env.DODO_TOPUP_200_INR  || 'TOPUP_UNSET4']: TOPUP_PACKS[0].credits,
  [process.env.DODO_TOPUP_600_INR  || 'TOPUP_UNSET5']: TOPUP_PACKS[1].credits,
  [process.env.DODO_TOPUP_2000_INR || 'TOPUP_UNSET6']: TOPUP_PACKS[2].credits,
}

// Plan config, shared by the USD and INR products (same tier, same credits —
// only the charge currency differs). Spark is the India-only entry tier.
type PlanConfig = { credits: number; dailyCredits: number; plan: string; label: string }
// Credits come from PLAN_FACTS (src/lib/plans.ts), the single source of truth, so the site and the grant cannot drift.
const SPARK:   PlanConfig = { credits: PLAN_FACTS.spark.credits,   dailyCredits: 2,   plan: 'spark',   label: 'Spark'   }
const STARTER: PlanConfig = { credits: PLAN_FACTS.starter.credits, dailyCredits: 6,   plan: 'starter', label: 'Starter' }
const BUILDER: PlanConfig = { credits: PLAN_FACTS.builder.credits, dailyCredits: 20,  plan: 'builder', label: 'Builder' }
const PRO:     PlanConfig = { credits: PLAN_FACTS.pro.credits,     dailyCredits: 60,  plan: 'pro',     label: 'Pro'     }
const GROWTH:  PlanConfig = { credits: LARGE_PLAN_CREDITS.growth, dailyCredits: 160, plan: 'growth',  label: 'Growth'  }
const SCALE:   PlanConfig = { credits: LARGE_PLAN_CREDITS.scale,  dailyCredits: 400, plan: 'scale',   label: 'Scale'   }

// Keyed by Dodo product ID env var. INR product IDs map to the SAME config, so
// a rupee checkout grants credits/plan identically — without these the payment
// would succeed but grant nothing.
const PLANS: Record<string, PlanConfig> = {
  // USD
  [process.env.DODO_PRODUCT_STARTER          || 'UNSET_ST1']: STARTER,
  [process.env.DODO_PRODUCT_STARTER_ANNUAL   || 'UNSET_ST2']: STARTER,
  [process.env.DODO_PRODUCT_BUILDER          || 'UNSET_B1']:  BUILDER,
  [process.env.DODO_PRODUCT_BUILDER_ANNUAL   || 'UNSET_B2']:  BUILDER,
  [process.env.DODO_PRODUCT_PRO              || 'UNSET_P1']:  PRO,
  [process.env.DODO_PRODUCT_PRO_ANNUAL       || 'UNSET_P2']:  PRO,
  [process.env.DODO_PRODUCT_GROWTH           || 'UNSET_G1']:  GROWTH,
  [process.env.DODO_PRODUCT_GROWTH_ANNUAL    || 'UNSET_G2']:  GROWTH,
  [process.env.DODO_PRODUCT_SCALE            || 'UNSET_S1']:  SCALE,
  [process.env.DODO_PRODUCT_SCALE_ANNUAL     || 'UNSET_S2']:  SCALE,
  // India (INR) — including the Spark entry tier
  [process.env.DODO_PRODUCT_SPARK_INR        || 'UNSET_SPK1']: SPARK,
  [process.env.DODO_PRODUCT_SPARK_ANNUAL_INR || 'UNSET_SPK2']: SPARK,
  [process.env.DODO_PRODUCT_STARTER_INR      || 'UNSET_ST1I']: STARTER,
  [process.env.DODO_PRODUCT_STARTER_ANNUAL_INR || 'UNSET_ST2I']: STARTER,
  [process.env.DODO_PRODUCT_BUILDER_INR      || 'UNSET_B1I']:  BUILDER,
  [process.env.DODO_PRODUCT_BUILDER_ANNUAL_INR || 'UNSET_B2I']: BUILDER,
  [process.env.DODO_PRODUCT_PRO_INR          || 'UNSET_P1I']:  PRO,
  [process.env.DODO_PRODUCT_PRO_ANNUAL_INR   || 'UNSET_P2I']:  PRO,
  // Spark USD (in case it's ever sold in USD — spark_monthly=$6)
  [process.env.DODO_PRODUCT_SPARK            || 'UNSET_SPK3']: SPARK,
  [process.env.DODO_PRODUCT_SPARK_ANNUAL     || 'UNSET_SPK4']: SPARK,
}

// Longer than Dodo's retries of a first-charge event, far shorter than the shortest billing period.
const FIRST_CHARGE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000

// Report a paid conversion to Meta (Conversions API). Server-side is the only
// place with the real payment id + amount and it can't be blocked. Value comes
// from the plan key stashed in checkout metadata; eventId is the payment id so
// Meta dedupes retries. Best-effort — sendMetaEvent no-ops without creds and
// never throws.
async function reportMetaPurchase(
  req: NextRequest,
  event: Record<string, unknown> & { data?: unknown },
  metadata: Record<string, unknown>,
  userEmail: string | undefined,
  dedupeId: string,
) {
  const planKey = (metadata.plan as string | undefined) || ''
  const currency = (metadata.currency as string | undefined) === 'INR' ? 'INR' : 'USD'
  const value = (currency === 'INR' ? PLAN_VALUE_INR[planKey] : PLAN_VALUE[planKey]) ?? 0
  const evData = event.data as Record<string, unknown> | undefined
  const paymentId = String(evData?.payment_id || dedupeId || '')
  await sendMetaEvent({
    eventName: 'Purchase',
    eventId: `purchase_${paymentId}`,
    email: userEmail || null,
    value,
    currency,
    clientIp: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
    userAgent: req.headers.get('user-agent'),
  })
}

export async function POST(req: NextRequest) {
  let body = ''
  try {
    body = await req.text()
  } catch {
    return NextResponse.json({ error: 'Cannot read body' }, { status: 400 })
  }

  // ── Signature verification (FAIL CLOSED) ────────────────────────────────
  // This endpoint grants credits/plans with the service-role key, so an
  // unverified body must never be trusted. Reject bad/missing signatures and,
  // in production, refuse to run at all if the secret isn't configured.
  const webhookSecret = process.env.DODO_WEBHOOK_SECRET
  const headerId  = req.headers.get('webhook-id')        || req.headers.get('svix-id')        || ''
  const headerTs  = req.headers.get('webhook-timestamp') || req.headers.get('svix-timestamp') || ''
  const headerSig = req.headers.get('webhook-signature') || req.headers.get('svix-signature') || ''

  if (webhookSecret && webhookSecret.length > 10) {
    if (!headerId || !headerTs || !headerSig) {
      console.error('Dodo webhook rejected: missing signature headers')
      return NextResponse.json({ error: 'Missing signature headers' }, { status: 400 })
    }
    try {
      const { Webhook } = await import('svix')
      new Webhook(webhookSecret).verify(body, {
        'svix-id':        headerId,
        'svix-timestamp': headerTs,
        'svix-signature': headerSig,
      })
    } catch (sigErr) {
      console.error('Dodo webhook rejected: signature verification failed:', String(sigErr))
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }
  } else if (process.env.NODE_ENV === 'production') {
    console.error('Dodo webhook rejected: DODO_WEBHOOK_SECRET not configured in production')
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 })
  }

  let event: Record<string, unknown>
  try {
    event = JSON.parse(body)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const eventType = String(event.type || '')
  console.log('Dodo event:', eventType)

  // Hoisted so the catch below can release the idempotency claims on failure.
  const dedupeId = headerId || String((event.data as Record<string, unknown> | undefined)?.payment_id || (event as Record<string, unknown>).id || '')
  // Every processed_webhooks claim taken during this delivery — the catch
  // releases ALL of them so a retried delivery re-runs the full grant.
  const claimedKeys: string[] = []
  if (dedupeId) claimedKeys.push(dedupeId)

  try {
    const admin = getAdmin()

    // ── Idempotency: webhooks are retried; never apply the same event twice ──
    if (dedupeId) {
      const { error: dupeErr } = await admin
        .from('processed_webhooks')
        .insert({ id: dedupeId, source: 'dodo' })
      if (dupeErr?.code === '23505') {
        // Primary-key conflict → already processed this delivery
        console.log('Dodo webhook duplicate ignored:', dedupeId)
        return NextResponse.json({ received: true, duplicate: true })
      }
      // Any other insert error: log but still process (don't drop a real payment)
      if (dupeErr) console.warn('Dodo dedupe insert failed (processing anyway):', String(dupeErr.message || dupeErr))
    }

    const metadata =
      (event.data as Record<string, unknown> | undefined)?.metadata as Record<string, unknown> | undefined ||
      (event.metadata as Record<string, unknown> | undefined) || {}

    const userId = (metadata.user_id as string | undefined) || null

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const eventDataAny = (event.data as any)
    // product_cart/items cover one-time cart-style payment payloads. Dodo's
    // Subscription resource (subscription.active/.renewed, and a subscription's
    // payment.succeeded) carries product_id as a top-level field instead —
    // confirmed via docs.dodopayments.com's Subscription object schema after
    // the first-ever live subscription purchase (2026-09-16, Spark/INR) came
    // through with an empty productId here and silently granted nothing.
    const productId = String(
      eventDataAny?.product_cart?.[0]?.product_id ||
      eventDataAny?.items?.[0]?.product_id ||
      eventDataAny?.product_id ||
      event.product_id || ''
    )

    if (!userId) {
      // A real payment with no user to credit is a silent money-taken/nothing-
      // granted black hole — alert a human to reconcile it manually instead of
      // just logging into the void. Still ack: retries can't fix missing metadata.
      console.warn('No user_id in event metadata for', eventType)
      if (eventType === 'payment.succeeded' || eventType === 'subscription.active') {
        sendAdminPaymentAlert(
          'UNKNOWN USER — reconcile manually',
          `⚠ ${eventType} arrived with NO user_id metadata. product=${productId || 'unknown'} webhook-id=${dedupeId || 'none'} — find the payment in the Dodo dashboard and grant credits by hand.`
        ).catch(() => {})
      }
      return NextResponse.json({ received: true, warning: 'no user_id' })
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('email, credits, plan, referred_by')
      .eq('id', userId)
      .single()
    const userEmail = profile?.email as string | undefined
    const referredByUserId = profile?.referred_by as string | undefined

    // Payment failed → dunning email, escalating tone across up to 3 retries.
    // Attempt count lives in email_events (kind='payment-failed') and is reset
    // to zero the moment a payment actually succeeds (see payment.succeeded /
    // subscription.renewed below) so a later, unrelated failure starts fresh.
    if (eventType === 'payment.failed') {
      // A failed domain payment is not a plan payment: no plan-billing dunning email. The person can retry on the same payment page.
      if (metadata.purchase_type === 'commerce_order') return NextResponse.json({ received: true })
      if (userEmail) {
        (async () => {
          try {
            const { data: ev } = await admin.from('email_events').select('sent_count').eq('user_id', userId).eq('kind', 'payment-failed').single()
            const attemptNumber = (ev?.sent_count ?? 0) + 1
            await sendPaymentFailedEmail(userEmail, profile?.plan as string | undefined, attemptNumber)
            await admin.from('email_events').upsert({ user_id: userId, kind: 'payment-failed', sent_count: attemptNumber, last_sent_at: new Date().toISOString() })
          } catch { /* fire-and-forget; email_events may not exist yet */ }
        })()
      }
      console.log(`Payment failed for ${userId}`)
      return NextResponse.json({ received: true })
    }

    // Refund → confirmation email + reverse any affiliate commission tied to
    // this payment (see src/lib/affiliate.ts — a no-op if there isn't one,
    // and it deliberately does NOT touch a commission already marked paid).
    if (eventType === 'refund.succeeded' || eventType === 'payment.refunded' || eventType === 'refund.created') {
      if (userEmail) sendRefundEmail(userEmail).catch(() => {})
      const refundedPaymentId = String(eventDataAny?.payment_id || '')
      // Awaited (not fire-and-forget): a serverless function can be frozen
      // the moment the response is sent, which would silently drop an
      // un-awaited background task — same reasoning as reportMetaPurchase
      // below. reverseAffiliateCommissionForPayment never throws itself.
      if (refundedPaymentId) await reverseAffiliateCommissionForPayment(admin, refundedPaymentId)
      console.log(`Refund processed for ${userId}`)
      return NextResponse.json({ received: true })
    }

    // Domain / Workspace order (ResellerClub, src/lib/domains): register or provision once payment is confirmed.
    // Idempotent: fulfilOrder only acts on an order still waiting for payment, so a retried delivery does nothing twice.
    if (eventType === 'payment.succeeded' && metadata.purchase_type === 'commerce_order') {
      const orderId = String(metadata.commerce_order_id || '')
      if (orderId) {
        const { getProvider } = await import('@/lib/domains')
        const { supabaseStore } = await import('@/lib/domains/store')
        const { fulfilOrder } = await import('@/lib/domains/orders')
        const provider = getProvider()
        if (!provider) {
          afterAnswer(sendAdminPaymentAlert(userEmail || 'unknown', `Domain order ${orderId} was paid but the domain provider is not configured. Fulfil it by hand.`).catch(() => {}))
        } else {
          const store = supabaseStore(admin)
          // The registrar is charged for real, so the amount paid must cover the order before anything is registered.
          const { paymentCoversOrder } = await import('@/lib/domains/payment-check')
          const pending = await store.getOrder(orderId)
          const covers = pending ? paymentCoversOrder(pending.total_cents, event.data as Record<string, unknown> | undefined) : { verdict: 'ok' as const }
          if (covers.verdict === 'short') {
            afterAnswer(sendAdminPaymentAlert(userEmail || 'unknown', `Domain order ${orderId} was NOT fulfilled: ${'reason' in covers ? covers.reason : 'payment too low'}. The order stays awaiting_payment; check the payment in Dodo, then fix or refund.`).catch(() => {}))
            return NextResponse.json({ received: true, held: true })
          }
          if (covers.verdict === 'unverified') {
            afterAnswer(sendAdminPaymentAlert(userEmail || 'unknown', `Domain order ${orderId} was fulfilled but the paid amount could not be read from the payment event (${covers.reason}). Check it in Dodo.`).catch(() => {}))
          }
          const r = await fulfilOrder({ provider, store }, orderId)
          if (!r.ok) sendAdminPaymentAlert(userEmail || 'unknown', `Domain order ${orderId} was paid but did not finish (${r.status}). Open it in commerce_orders.`).catch(() => {})
          // Tell the customer, once: only the delivery that did the work sends the email. Awaited so a frozen function cannot drop it.
          if (r.ran) {
            try {
              const [{ orderMail }, { sendEmail }] = await Promise.all([import('@/lib/domains/notify'), import('@/lib/email/transport')])
              const order = await store.getOrder(orderId)
              if (order) {
                const mail = orderMail(order, r.ok ? 'done' : 'attention', process.env.NEXT_PUBLIC_APP_URL || 'https://wyberai.com')
                await sendEmail({ from: 'WyberAi <hello@wyberai.com>', to: mail.to, subject: mail.subject, text: mail.text })
              }
            } catch (e) { console.error('[domains] customer email failed', orderId, e instanceof Error ? e.message : e) }
          }
        }
      }
      return NextResponse.json({ received: true })
    }

    // Domain purchase confirmation: buy the domain via Vercel and attach it
    // to the project. Distinct from credit top-ups/plans — keyed by metadata,
    // not productId, since the domain product is pay-what-you-want.
    if (eventType === 'payment.succeeded' && metadata.purchase_type === 'domain') {
      const purchaseId = String(metadata.domain_purchase_id || '')
      const domain = String(metadata.domain || '')
      const projectIdForDomain = String(metadata.project_id || '') || null
      if (purchaseId && domain) {
        try {
          const { data: purchaseRow } = await admin
            .from('domain_purchases')
            .select('price_cents, contact_info')
            .eq('id', purchaseId)
            .single()
          if (!purchaseRow?.contact_info) throw new Error('No contact_info stored for this purchase')

          // WYBERAI_DOMAINS is a separately-scoped token with Vercel Registrar API
          // access (the original VERCEL_TOKEN lacked the right scope for it).
          const VERCEL_TOKEN = process.env.WYBERAI_DOMAINS || process.env.VERCEL_TOKEN
          const VERCEL_TEAM = process.env.VERCEL_TEAM_ID
          const teamQ = VERCEL_TEAM ? `?teamId=${VERCEL_TEAM}` : ''
          // Old v4/v5 domains/buy was sunset Nov 9 2025 → Registrar API, which
          // additionally requires years, expectedPrice, and ICANN contact info.
          const buyRes = await fetch(`https://api.vercel.com/v1/registrar/domains/${encodeURIComponent(domain)}/buy${teamQ}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              autoRenew: false,
              years: 1,
              expectedPrice: (purchaseRow.price_cents as number) / 100,
              contactInformation: purchaseRow.contact_info,
            }),
          })
          const buyData = await buyRes.json()
          if (!buyRes.ok) throw new Error(buyData?.message || buyData?.error?.message || `Vercel buy failed: ${buyRes.status}`)

          await admin.from('domain_purchases').update({
            status: 'purchased', purchased_at: new Date().toISOString(),
          }).eq('id', purchaseId)

          if (projectIdForDomain) {
            await admin.from('projects').update({ custom_domain: domain }).eq('id', projectIdForDomain)
          }
          console.log(`Domain purchased: ${domain} for ${userId}`)
          if (userEmail) sendAdminPaymentAlert(userEmail, `Domain purchase: ${domain}`).catch(() => {})
        } catch (buyErr) {
          console.error('Domain purchase failed after payment:', String(buyErr))
          await admin.from('domain_purchases').update({ status: 'failed' }).eq('id', purchaseId)
        }
      }
      return NextResponse.json({ received: true })
    }

    // Marketplace purchase confirmation: clone the listing's source into a
    // new project owned by the buyer. Distinct from top-ups/plans — keyed by
    // metadata, not productId, since the marketplace product is pay-what-you-want.
    if (eventType === 'payment.succeeded' && metadata.purchase_type === 'marketplace_listing') {
      const purchaseId = String(metadata.purchase_id || '')
      const listingId = String(metadata.listing_id || '')
      const evData = event.data as Record<string, unknown> | undefined
      const paymentId = String(evData?.payment_id || dedupeId || '')

      if (purchaseId && listingId) {
        try {
          const { data: purchaseRow } = await admin
            .from('marketplace_purchases')
            .select('status, seller_id, seller_earning_usd')
            .eq('id', purchaseId)
            .single()

          // Already fulfilled (e.g. a retried delivery that got past the
          // top-level dedupe check some other way) — don't clone a second project.
          if (purchaseRow?.status === 'fulfilled') {
            return NextResponse.json({ received: true, duplicate: true })
          }

          const { data: listing } = await admin
            .from('marketplace_listings')
            .select('title, description, framework, files, sales_count')
            .eq('id', listingId)
            .single()
          if (!listing) throw new Error('Listing not found')

          const normalizedFiles = templateFilesToProjectFiles(listing.files, listing.title)

          const { data: project, error: projErr } = await admin
            .from('projects')
            .insert({
              user_id: userId,
              name: listing.title,
              description: listing.description,
              framework: listing.framework || 'react-vite',
              files: normalizedFiles,
              is_public: false,
            })
            .select('id')
            .single()
          if (projErr || !project) throw new Error(projErr?.message || 'Could not create project')

          try {
            await admin.from('project_messages').insert({
              project_id: project.id,
              role: 'assistant',
              content: `You've purchased **${listing.title}** from the marketplace. Take a look at the preview and tell me how you'd like to customize it — change colors, add features, rename sections, anything.`,
            })
          } catch { /* non-critical */ }

          await admin.from('marketplace_purchases').update({
            status: 'fulfilled',
            dodo_payment_id: paymentId,
            delivered_project_id: project.id,
            updated_at: new Date().toISOString(),
          }).eq('id', purchaseId)

          await admin.from('marketplace_listings').update({
            sales_count: (listing.sales_count || 0) + 1,
          }).eq('id', listingId)

          // Track the seller's cut — no automated payout yet, settled manually.
          if (purchaseRow?.seller_id && purchaseRow.seller_earning_usd) {
            const { data: sellerProfile } = await admin
              .from('profiles')
              .select('pending_earnings_usd')
              .eq('id', purchaseRow.seller_id)
              .single()
            await admin.from('profiles').update({
              pending_earnings_usd: Number(sellerProfile?.pending_earnings_usd || 0) + Number(purchaseRow.seller_earning_usd),
              updated_at: new Date().toISOString(),
            }).eq('id', purchaseRow.seller_id)
          }

          console.log(`Marketplace purchase fulfilled: listing ${listingId} → project ${project.id} for ${userId}`)
          if (userEmail) sendAdminPaymentAlert(userEmail, `Marketplace purchase: ${listing.title}`).catch(() => {})
        } catch (fulfillErr) {
          console.error('Marketplace fulfillment failed after payment:', String(fulfillErr))
          await admin.from('marketplace_purchases').update({ status: 'failed' }).eq('id', purchaseId)
          // Don't swallow this as received:true with no project delivered —
          // fall through to the catch below so Dodo retries and the claim releases.
          throw fulfillErr
        }
      }
      return NextResponse.json({ received: true })
    }

    if (eventType === 'payment.succeeded' || eventType === 'subscription.active') {
      // Mark the matching checkout_attempts row converted so the cart-
      // abandonment cron never nudges someone who already paid. Scoped to
      // the plan_key actually paid for (metadata.plan, set at checkout
      // creation) — NOT just "any unconverted row for this user". Confirmed
      // live: an unscoped update marked an unrelated, never-paid Starter
      // attempt as "converted" the moment a completely different purchase
      // succeeded for the same user, which would have hidden a real broken-
      // price incident (a mispriced annual product) behind a false-positive
      // conversion. Best-effort; table may not exist yet if migration
      // 20260726000000 hasn't been applied.
      const paidPlanKey = metadata.plan as string | undefined
      if (paidPlanKey) {
        admin.from('checkout_attempts')
          .update({ converted: true, converted_at: new Date().toISOString() })
          .eq('user_id', userId).eq('plan_key', paidPlanKey).eq('converted', false)
          .then(() => {}, () => {})
      }

      // Check if it's a top-up first
      const topupCredits = TOPUPS[productId]
      if (topupCredits) {
        // Atomic when the adjust_credits RPC exists (migration
        // 20260702130000); read-then-write fallback until it's applied.
        let newBalance: number | null = null
        const { data: adjusted, error: adjErr } = await admin.rpc('adjust_credits', {
          p_user_id: userId, p_delta: topupCredits,
        })
        if (!adjErr && typeof adjusted === 'number') newBalance = adjusted
        if (newBalance === null) {
          const before = (profile?.credits as number) || 0
          newBalance = before + topupCredits
          const { error: updErr } = await admin.from('profiles').update({
            credits: newBalance,
            updated_at: new Date().toISOString(),
          }).eq('id', userId)
          // A failed grant must NOT be acked — throw so the catch below
          // releases the idempotency claim and Dodo retries the delivery.
          if (updErr) throw updErr
        }
        console.log(`Topup +${topupCredits} for ${userId}`)
        await markHolidayPaid(admin, userId)
        if (userEmail) {
          afterAnswer(sendTopupEmail(userEmail, topupCredits, newBalance).catch(() => {}))
          afterAnswer(sendAdminPaymentAlert(userEmail, `Top-up: ${topupCredits} credits`).catch(() => {}))
        }
        await reportMetaPurchase(req, event, metadata, userEmail, dedupeId)
        // A top-up is a real payment — the referred-by-a-friend reward is
        // "first real payment", not "first subscription", so it fires here
        // too. Idempotent on the referred user (see rewardReferrerOnFirstPayment).
        await rewardReferrerOnFirstPayment(admin, referredByUserId, userId)
        return NextResponse.json({ received: true })
      }

      const planConfig = PLANS[productId]
      if (!planConfig) {
        // Dump the raw data keys/values (truncated) so a future shape mismatch
        // is diagnosable from logs alone, not by re-deriving it from timestamps.
        console.warn('Dodo webhook: unknown product, no plan change:', productId, '— raw data:', JSON.stringify(eventDataAny).slice(0, 500))
        return NextResponse.json({ received: true, warning: 'unknown product' })
      }

      // Plan credits are ADDED to the existing balance (top-ups "never expire"
      // — activation must not wipe them). Because payment.succeeded and
      // subscription.active BOTH fire for the same subscribe (and were harmless
      // when this was a SET), the grant is deduped across the pair on the
      // subscription id: whichever event lands first grants, the other only
      // refreshes the plan fields. A renewal's payment.succeeded reuses the
      // same subscription id, so it can't re-grant either — renewals are
      // credited by the subscription.renewed handler below.
      const evData = event.data as Record<string, unknown> | undefined
      const subscriptionRef = String(evData?.subscription_id || evData?.payment_id || evData?.id || dedupeId || '')
      let grantCredits = true
      if (subscriptionRef) {
        const grantKey = `plan-grant:${userId}:${subscriptionRef}`
        const { error: grantDupeErr } = await admin
          .from('processed_webhooks')
          .insert({ id: grantKey, source: 'dodo-plan-grant' })
        if (grantDupeErr?.code === '23505') {
          grantCredits = false
        } else if (grantDupeErr) {
          console.warn('Plan-grant dedupe insert failed (granting anyway):', String(grantDupeErr.message || grantDupeErr))
        } else {
          claimedKeys.push(grantKey)
        }
      }

      let newBalance: number | null = null
      if (grantCredits) {
        const { data: adjusted, error: adjErr } = await admin.rpc('adjust_credits', {
          p_user_id: userId, p_delta: planConfig.credits,
        })
        if (!adjErr && typeof adjusted === 'number') newBalance = adjusted
      }
      const planUpdate: Record<string, unknown> = {
        plan: planConfig.plan,
        daily_credits: planConfig.dailyCredits,
        subscription_status: 'active',
        updated_at: new Date().toISOString(),
      }
      // RPC unavailable (missing grant) → non-atomic fallback add
      if (grantCredits && newBalance === null) {
        planUpdate.credits = ((profile?.credits as number) || 0) + planConfig.credits
      }
      const { error: planErr } = await admin.from('profiles').update(planUpdate).eq('id', userId)
      if (planErr) throw planErr // unacked → Dodo retries (all claims released below)
      await markHolidayPaid(admin, userId)
      console.log(`Plan activated: ${planConfig.plan} for ${userId} (credits ${grantCredits ? `+${planConfig.credits}` : 'already granted'})`)
      if (userEmail && grantCredits) {
        afterAnswer(sendUpgradeConfirmEmail(userEmail, planConfig.label, planConfig.credits).catch(() => {}))
        afterAnswer(sendAdminPaymentAlert(userEmail, `${planConfig.label} plan`).catch(() => {}))
      }
      // A payment just went through — clear any payment-failed dunning streak.
      admin.from('email_events').delete().eq('user_id', userId).eq('kind', 'payment-failed').then(() => {}, () => {})
      // Report the Meta Purchase once — on the event that actually grants (the
      // payment.succeeded / subscription.active pair fires twice per subscribe).
      if (grantCredits) await reportMetaPurchase(req, event, metadata, userEmail, dedupeId)

      // Affiliate commission — only on the event that actually grants (same
      // guard as the Meta report above, so the payment.succeeded/
      // subscription.active pair never double-accrues). Deliberately scoped
      // to plan subscriptions only, not one-time top-ups (top-ups return
      // earlier, above) — known v1 limitation, not an oversight.
      if (grantCredits) {
        const commissionPaymentId = String(evData?.payment_id || dedupeId || '')
        const chargeUsd = PLAN_VALUE[String(metadata.plan || '')] ?? 0
        // Awaited, same reasoning as reportMetaPurchase above — this never
        // throws itself, but an un-awaited call risks being silently
        // dropped if the serverless function freezes right after response.
        await accrueAffiliateCommission(admin, {
          referredByUserId, referredUserId: userId,
          dodoEventType: eventType, dodoPaymentId: commissionPaymentId,
          planKey: String(metadata.plan || ''), chargeUsd,
        })
        // Free-credit referral reward — "first real payment", same guard as
        // the affiliate accrual above so the payment.succeeded/
        // subscription.active pair never double-pays. Idempotent on the
        // referred user regardless, so this is a belt-and-braces guard, not
        // the only one.
        await rewardReferrerOnFirstPayment(admin, referredByUserId, userId)
      }
    }

    if (eventType === 'subscription.renewed') {
      // Dodo sends this on the FIRST charge too, next to subscription.active and payment.succeeded, in no fixed order.
      // Those two grant the first month, so granting here as well gave a new subscriber twice the credits.
      // No grant record yet = the first charge arriving ahead of them (or a subscription older than the record, whose
      // payment.succeeded grants). A record only a few days old = this same first charge. A billing period is at
      // least a month, so only an older record means a real renewal.
      const subscriptionId = String(eventDataAny?.subscription_id || '')
      let firstCharge = false
      if (subscriptionId) {
        const { data: grant, error: grantErr } = await admin
          .from('processed_webhooks')
          .select('created_at')
          .eq('id', `plan-grant:${userId}:${subscriptionId}`)
          .maybeSingle()
        if (grantErr) throw grantErr // unacked → Dodo retries
        firstCharge = !grant || Date.now() - Date.parse(grant.created_at) < FIRST_CHARGE_WINDOW_MS
      }
      const planConfig = PLANS[productId]
      if (planConfig && !firstCharge) {
        const rollover = Math.min(profile?.credits || 0, planConfig.credits)
        const newBalance = planConfig.credits + rollover
        const { error: renewErr } = await admin.from('profiles').update({
          credits: newBalance,
          updated_at: new Date().toISOString(),
        }).eq('id', userId)
        if (renewErr) throw renewErr // unacked → Dodo retries
        console.log(`Renewed for ${userId}, rollover: ${rollover}`)
        if (userEmail) {
          afterAnswer(sendRenewalEmail(userEmail, planConfig.label, planConfig.credits, rollover).catch(() => {}))
          afterAnswer(sendAdminPaymentAlert(userEmail, `${planConfig.label} renewal`).catch(() => {}))
        }
        // Renewal succeeded — clear any payment-failed dunning streak.
        admin.from('email_events').delete().eq('user_id', userId).eq('kind', 'payment-failed').then(() => {}, () => {})

        // Affiliate commission on renewal too — the advertised program is
        // "30% recurring, for the lifetime of the subscription," not a
        // one-time payout, so this has to fire on every renewal independently
        // from the initial payment.succeeded/subscription.active accrual above.
        const renewalPaymentId = String(eventDataAny?.payment_id || dedupeId || '')
        const renewalChargeUsd = PLAN_VALUE[String(metadata.plan || '')] ?? 0
        await accrueAffiliateCommission(admin, {
          referredByUserId, referredUserId: userId,
          dodoEventType: eventType, dodoPaymentId: renewalPaymentId,
          planKey: String(metadata.plan || ''), chargeUsd: renewalChargeUsd,
        })
      }
    }

    if (eventType === 'subscription.cancelled') {
      const { data: cancelProfile } = await admin.from('profiles').select('email, plan').eq('id', userId).single()
      // Keep the credit balance — top-ups never expire and the user paid for
      // what's left. Only the plan drops to free; daily_credits returns to the
      // free-tier drip (3) so a cancelled Scale user doesn't keep receiving
      // 400/day from the add_daily_credits cron.
      await admin.from('profiles').update({
        plan: 'free',
        daily_credits: 3,
        subscription_status: 'cancelled',
        updated_at: new Date().toISOString(),
      }).eq('id', userId)
      console.log(`Cancelled for ${userId} (balance kept)`)
      const planLabel = cancelProfile?.plan ?? 'plan'
      if (cancelProfile?.email) sendCancellationEmail(cancelProfile.email, planLabel).catch(() => {})
    }

    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('Webhook DB error:', String(err))
    await alertFounder({ source: 'server', message: `A payment came in but was not applied: ${err instanceof Error ? err.message : String(err)}`, path: 'POST /api/dodo/webhook' })
    // A failed grant must never be acked with 200: the user paid, and the
    // provider's retry — the one chance to fix it — would then be swallowed
    // as a duplicate by the idempotency claims taken above. Release every
    // claim from this delivery (including the plan-grant key) and return 500
    // so Dodo redelivers and the grant re-runs.
    if (claimedKeys.length > 0) {
      try { await getAdmin().from('processed_webhooks').delete().in('id', claimedKeys) } catch { /* best-effort */ }
    }
    return NextResponse.json({ error: 'Processing failed — retry' }, { status: 500 })
  }
}
