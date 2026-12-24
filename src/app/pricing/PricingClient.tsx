'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { type Currency, formatPrice } from '@/lib/currency'
import { useT } from '@/lib/i18n/useT'
import { useLocale } from '@/lib/i18n/LocaleProvider'
import { I18N_ENABLED } from '@/lib/i18n/locales'
import { PRICING_STRINGS } from '@/lib/i18n/dict/pricing'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { LaunchStrip } from '@/components/shared/LaunchStrip'
import { HolidayOfferNote } from '@/components/HolidayOfferNote'
import { creditCost, estimateFeatureCost, PREVIEW_ACCESS_GAME_COST, IMAGE_GEN_COST } from '@/lib/credits'
import { track } from '@/lib/track'
import { PLAN_FACTS, TOPUP_PACKS } from '@/lib/plans'

const BRAND = 'var(--sg-brand)'

// ── Plan definitions ──────────────────────────────────────────────────────────
// USD is the sticker price; INR fields are smart-localized India price points
// (not an FX conversion). `inrOnly` plans (Spark) show only in the INR view.

const PLANS = [
  {
    id: 'spark',
    name: 'Spark',
    inrOnly: true,
    monthlyPrice: 6,
    annualPrice: 5,
    monthlyPriceINR: 499,
    annualPriceINR: 399,
    planKey: 'spark_monthly',
    color: 'var(--sg-ink)',
    highlight: false,
    badgeKey: 'badgeSpark',
    taglineKey: 'taglineSpark',
    credits: PLAN_FACTS.spark.credits,
    perCredit: '₹3.3',
    perCreditINR: '₹3.3',
    featureKeys: ['featureSpark1', 'featureSpark2', 'featureSpark3', 'featureSpark4', 'featureSpark5', 'featureSpark6'],
  },
  {
    id: 'starter',
    name: 'Starter',
    monthlyPrice: 29,
    annualPrice: 23,
    monthlyPriceINR: 1499,
    annualPriceINR: 1199,
    planKey: 'starter_monthly',
    color: 'var(--sg-ink)',
    highlight: false,
    badgeKey: null,
    taglineKey: 'taglineStarter',
    credits: PLAN_FACTS.starter.credits,
    perCredit: '$0.06',
    perCreditINR: '₹3.3',
    featureKeys: ['featureStarter1', 'featureStarter2', 'featureStarter3', 'featureStarter4', 'featureStarter5', 'featureStarter6', 'featureStarter7'],
  },
  {
    id: 'builder',
    name: 'Builder',
    monthlyPrice: 79,
    annualPrice: 63,
    monthlyPriceINR: 3999,
    annualPriceINR: 3199,
    planKey: 'builder_monthly',
    color: 'var(--sg-ink)',
    highlight: true,
    badgeKey: 'badgeBuilder',
    taglineKey: 'taglineBuilder',
    credits: PLAN_FACTS.builder.credits,
    perCredit: '$0.05',
    perCreditINR: '₹2.7',
    featureKeys: ['featureBuilder1', 'featureBuilder2', 'featureBuilder3', 'featureBuilder4', 'featureBuilder5', 'featureBuilder6', 'featureBuilder7'],
  },
  {
    id: 'pro',
    name: 'Pro',
    monthlyPrice: 199,
    annualPrice: 159,
    monthlyPriceINR: 9999,
    annualPriceINR: 7999,
    planKey: 'pro_monthly',
    color: 'var(--sg-ink)',
    highlight: false,
    badgeKey: 'badgePro',
    taglineKey: 'taglinePro',
    credits: PLAN_FACTS.pro.credits,
    perCredit: '$0.04',
    perCreditINR: '₹2.2',
    // featurePro6 ("Fable model access") retired with the two-model policy.
    featureKeys: ['featurePro1', 'featurePro2', 'featurePro3', 'featurePro4', 'featurePro5', 'featurePro7'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    monthlyPrice: null,
    annualPrice: null,
    monthlyPriceINR: null,
    annualPriceINR: null,
    planKey: null,
    color: 'var(--sg-ink)',
    highlight: false,
    badgeKey: null,
    taglineKey: 'taglineEnterprise',
    credits: 0,
    perCredit: null,
    perCreditINR: null,
    featureKeys: ['featureEnterprise1', 'featureEnterprise2', 'featureEnterprise3', 'featureEnterprise4', 'featureEnterprise5', 'featureEnterprise6'],
  },
]

const TOPUPS = [
  { credits: TOPUP_PACKS[0].credits, price: 19,  priceINR: 399,  key: 'topup_200',  label: 'Boost',  descKey: 'topupDescBoost' },
  { credits: TOPUP_PACKS[1].credits, price: 49,  priceINR: 999,  key: 'topup_600',  label: 'Power',  descKey: 'topupDescPower' },
  { credits: TOPUP_PACKS[2].credits, price: 99,  priceINR: 1999, key: 'topup_2000', label: 'Studio', descKey: 'topupDescStudio', hasBadge: true },
]

// Costs are computed from src/lib/credits.ts (the actual charging logic), not
// hand-maintained here — this table used to hardcode "30 credits" etc. as
// literal translated strings duplicated across 5 locales, which could silently
// drift from what a build actually charges the moment credits.ts changed.
// Each value is what the real charge point bills (see the comments), all on
// the 'fast' tier every build/edit now runs on (two-model policy). This used
// to pass tier 'default' (the retired Opus 2.5x multiplier) with no build
// size, so it advertised a 75-credit build that actually costs 30 or 80.
const CREDIT_TABLE: { actionKey: string; icon: string; cost?: string; free?: true }[] = [
  // One-shot builds are priced by complexity: simple = small tier, complex = large tier. A complex new build is
  // charged at the higher ('default') rate, so that is the top of the advertised range (measured: 160).
  { actionKey: 'creditActionWebBuild',    icon: '🌐', cost: `${creditCost('web-build', 'fast', 'small')}–${creditCost('web-build', 'default', 'large')}` },
  { actionKey: 'creditActionMobileBuild', icon: '📱', cost: `${creditCost('mobile-build', 'fast', 'small')}–${creditCost('mobile-build', 'default', 'large')}` },
  { actionKey: 'creditActionEdit',        icon: '✏️', cost: String(creditCost('small-edit', 'fast')) },
  // Bigger edits settle by measured size (EDIT_TIER_COSTS, medium..xl).
  { actionKey: 'creditActionComplexEdit', icon: '🧩', cost: `${estimateFeatureCost('medium', 'fast')}–${estimateFeatureCost('xl', 'fast')}` },
  // /api/plan charges creditCost('plan', 'default').
  { actionKey: 'creditActionBuildPlan',   icon: '🗺️', cost: String(creditCost('plan', 'default')) },
  { actionKey: 'creditActionImageGen',    icon: '🎨', cost: String(IMAGE_GEN_COST) },
  { actionKey: 'creditActionHeroImageRegen', icon: '✨', cost: String(creditCost('hero-image-gen')) },
  { actionKey: 'creditActionSeoScan',     icon: '🔎', cost: String(creditCost('seo-scan')) },
  { actionKey: 'creditActionAudioGen',    icon: '🎙️', cost: String(creditCost('audio-gen')) },
  { actionKey: 'creditActionPreviewAccess', icon: '📱', cost: String(creditCost('preview-access')) },
  { actionKey: 'creditActionDeploy',      icon: '🚀', free: true },
  { actionKey: 'creditActionGithub',      icon: '📦', free: true },
  { actionKey: 'creditActionAutoFix',     icon: '🔧', free: true },
]

// ── Icons ─────────────────────────────────────────────────────────────────────

const IcoCheck = ({ color = 'var(--sg-hot)' }: { color?: string }) => (
  <svg width="11" height="11" viewBox="0 0 12 12" style={{ flexShrink: 0, marginTop: 1 }}>
    <path d="M2 6l3 3 5-5" stroke={color} strokeWidth="1.8" strokeLinecap="round" fill="none" />
  </svg>
)

// ── Plan card ──────────────────────────────────────────────────────────────────

function PlanCard({
  plan,
  annual,
  currency,
  loading,
  onCheckout,
  t,
}: {
  plan: typeof PLANS[0]
  annual: boolean
  currency: Currency
  loading: string | null
  onCheckout: (key: string) => void
  t: (key: keyof typeof PRICING_STRINGS['en'] & string) => string
}) {
  const inr = currency === 'INR'
  const monthly = inr ? plan.monthlyPriceINR : plan.monthlyPrice
  const annualUnit = inr ? plan.annualPriceINR : plan.annualPrice
  const price = annual ? annualUnit : monthly
  // Computed from the price shown (monthly or annual) and the credits, so the label can never drift from the plan cards.
  const perCredit = plan.perCredit && plan.credits && price ? (inr ? `₹${(price / plan.credits).toFixed(1)}` : `$${(price / plan.credits).toFixed(2)}`) : null
  const isLoading = loading === plan.planKey || loading === plan.planKey?.replace('monthly', 'annual')

  return (
    <div style={{
      position: 'relative',
      background: 'var(--sg-card)',
      border: plan.highlight ? '2px solid var(--sg-ink)' : '1px solid var(--sg-line)',
      borderRadius: 16,
      padding: '28px 24px',
      display: 'flex',
      flexDirection: 'column',
      gap: 0,
    }}>
      {plan.badgeKey && (
        <div style={{
          position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)',
          background: plan.highlight ? 'var(--sg-ink)' : 'var(--sg-brand)',
          color: plan.highlight ? 'var(--sg-bg)' : 'var(--sg-on-brand)', fontSize: 11, fontWeight: 700, padding: '4px 12px',
          borderRadius: 999, letterSpacing: '0.08em', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)', textTransform: 'uppercase',
        }}>{t(plan.badgeKey as any)}</div>
      )}

      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: plan.color, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>{plan.name}</div>
        <div style={{ fontSize: 12, color: 'var(--sg-ink3)', marginBottom: 16, lineHeight: 1.5 }}>{t(plan.taglineKey as any)}</div>

        {price != null ? (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 42, fontWeight: 800, letterSpacing: '-0.04em', color: 'var(--sg-ink)' }}>{formatPrice(price, currency)}</span>
            <span style={{ fontSize: 13, color: 'var(--sg-ink3)' }}>{t('perMonthSuffix')}{annual ? t('billedAnnuallySuffix') : ''}</span>
          </div>
        ) : (
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--sg-ink)' }}>{t('customPrice')}</div>
        )}

        {annual && price != null && monthly != null && annualUnit != null && (
          <div style={{ fontSize: 11, color: 'var(--sg-ink)', marginTop: 4, fontWeight: 600 }}>
            {t('savePrefix')}{formatPrice((monthly - annualUnit) * 12, currency)}{t('saveSuffix')}
          </div>
        )}
      </div>

      {/* Credit pills */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 22, flexWrap: 'wrap' }}>
        {plan.credits > 0 && (
          <div style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 20, background: 'var(--sg-soft)', border: '1px solid var(--sg-line)', color: 'var(--sg-ink)' }}>
            {plan.credits.toLocaleString()} {t('creditsPerMoSuffix')}
          </div>
        )}
        {perCredit && (
          <div style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 20, background: 'transparent', border: '1px solid var(--sg-line)', color: 'var(--sg-ink2)' }}>
            {perCredit}{t('perCreditSuffix')}
          </div>
        )}
      </div>

      {/* CTA */}
      {plan.planKey ? (
        <button
          onClick={() => onCheckout(annual ? plan.planKey!.replace('monthly', 'annual') : plan.planKey!)}
          disabled={!!isLoading}
          style={{
            width: '100%', padding: '14px 0', borderRadius: 999,
            background: isLoading ? 'var(--sg-bg2)' : plan.highlight ? 'var(--sg-ink)' : 'transparent',
            border: plan.highlight ? '1px solid var(--sg-ink)' : '1px solid var(--sg-ink)',
            color: isLoading ? 'var(--sg-ink3)' : plan.highlight ? 'var(--sg-bg)' : 'var(--sg-ink)',
            fontSize: 14, fontWeight: 700, cursor: isLoading ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', marginBottom: 22,
            boxShadow: 'none',
            transition: 'all 0.15s',
          }}
        >
          {isLoading ? t('redirecting') : t('startPlanCta').replace('{name}', plan.name)}
        </button>
      ) : (
        <a
          href="mailto:hello@wyberai.com?subject=Enterprise enquiry"
          style={{
            display: 'block', width: '100%', padding: '14px 0', borderRadius: 999,
            background: 'transparent', border: '1px solid var(--sg-ink)',
            color: 'var(--sg-ink)', fontSize: 14, fontWeight: 700, textDecoration: 'none',
            textAlign: 'center', fontFamily: 'inherit', marginBottom: 22,
          }}
        >
          {t('contactUs')}
        </a>
      )}

      {/* Divider */}
      <div style={{ borderTop: '1px solid var(--sg-line)', marginBottom: 18 }} />

      {/* Features */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {plan.featureKeys.map(fk => (
          <div key={fk} style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
            <IcoCheck color="var(--sg-hot)" />
            <span style={{ fontSize: 13, color: 'var(--sg-ink2)', lineHeight: 1.5 }}>{t(fk as any)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export function PricingClient({ initialCurrency }: { initialCurrency: Currency }) {
  const [annual, setAnnual] = useState(true)
  // Currency is fixed by the visitor's IP country, decided server-side. US and
  // India are FULLY separate: a US visitor sees the USD product with zero trace
  // of India, and there is no manual switch that could reveal the India entity.
  const currency = initialCurrency
  const [loading, setLoading] = useState<string | null>(null)
  const [user, setUser] = useState<{ id: string } | null>(null)
  const t = useT(PRICING_STRINGS)
  const { locale, setLocale } = useLocale()

  useEffect(() => {
    import('@/lib/supabase/client').then(({ createClient }) => {
      createClient().auth.getUser().then(({ data }) => setUser(data.user))
    })
  }, [])

  // Spark is India-only; hide it (and never show INR) outside the INR view.
  // Free tier is hidden for India (INR users must start with Spark).
  const visiblePlans = PLANS.filter(p => {
    if (currency === 'INR') return !(p as any).hideForINR
    return !p.inrOnly
  })

  // Checkout opens in a NEW tab so the app (and any in-flight build/session
  // state) stays alive — same-tab navigation meant users came back via the
  // browser Back button to a remounted editor. The blank tab must be opened
  // synchronously inside the click gesture; window.open after the fetch
  // resolves gets swallowed by popup blockers. Falls back to same-tab if the
  // popup was blocked anyway.
  const startCheckout = async (planKey: string) => {
    if (!user) { window.location.href = '/login?next=/pricing'; return }
    // Fires the instant the button is clicked — before the checkout fetch —
    // so this high-intent moment is captured even if checkout itself fails
    // or the popup gets blocked. Nothing tracked this click's plan/price
    // signal before today: the pricing page had zero events beyond the
    // sitewide PageView, meaning neither internal funnel analytics nor
    // Meta's ad-delivery algorithm had ever seen who was even trying to pay.
    const matchedPlan = PLANS.find(p => planKey.startsWith(p.planKey?.replace(/_monthly$/, '') ?? '\0'))
    const isAnnual = planKey.endsWith('_annual')
    const value = matchedPlan
      ? (currency === 'INR'
          ? (isAnnual ? matchedPlan.annualPriceINR : matchedPlan.monthlyPriceINR)
          : (isAnnual ? matchedPlan.annualPrice : matchedPlan.monthlyPrice))
      : undefined
    track('checkout_initiated', { planKey, currency, value })
    ;(window as unknown as { fbq?: (...a: unknown[]) => void }).fbq?.('track', 'InitiateCheckout', {
      content_name: planKey,
      currency,
      value,
    })
    setLoading(planKey)
    const tab = window.open('about:blank', '_blank')
    try {
      const res = await fetch('/api/dodo/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planKey, currency }),
      })
      const d = await res.json()
      if (d.url) {
        if (tab) tab.location.href = d.url
        else window.location.href = d.url
      } else {
        tab?.close()
        alert(d.error ?? 'Checkout error')
      }
    } catch {
      tab?.close()
      alert('Network error')
    } finally {
      setLoading(null)
    }
  }

  const handleCheckout = startCheckout
  const handleTopup = startCheckout

  return (
    <div style={{ background: 'transparent', color: 'var(--sg-ink)', fontFamily: 'var(--font-sans)' }}>

      {/* The page nav is the shared Signal nav; the language switch for the India view lives here. */}
      {currency === 'INR' && I18N_ENABLED && <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px clamp(16px,4vw,48px) 0' }}><LanguageToggle locale={locale} onChange={setLocale} /></div>}

      <LaunchStrip />

      {/* Hero */}
      <section style={{ padding: 'clamp(60px,8vw,100px) clamp(16px,4vw,48px) 0', textAlign: 'center' }}>
        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'none', pointerEvents: 'none' }} />
        </div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(32px,5vw,64px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.05, marginTop: 24, marginBottom: 16 }}>
          {t('heroTitleLine1')}<br />
          <span style={{ color: 'var(--sg-hot)' }}>
            {t('heroTitleLine2')}
          </span>
        </h1>
        <p style={{ fontSize: 'clamp(15px,1.5vw,18px)', color: 'var(--sg-ink3)', maxWidth: 520, margin: '0 auto 36px', lineHeight: 1.65 }}>
          {t('heroSubtitle')}
        </p>
        <HolidayOfferNote style={{ margin: '-18px auto 36px', color: 'var(--sg-hot)' }} />

        {/* Annual toggle */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: 'var(--sg-card)', border: '1px solid var(--sg-line)', borderRadius: 30, padding: '5px 6px', marginBottom: 56 }}>
          <button onClick={() => setAnnual(false)} style={{ padding: '7px 18px', borderRadius: 24, background: !annual ? 'var(--sg-bg2)' : 'transparent', border: !annual ? '1px solid var(--sg-line)' : 'none', color: !annual ? 'var(--sg-ink)' : 'var(--sg-ink3)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}>{t('toggleMonthly')}</button>
          <button onClick={() => setAnnual(true)} style={{ padding: '7px 18px', borderRadius: 24, background: annual ? 'var(--sg-bg2)' : 'transparent', border: annual ? '1px solid var(--sg-line)' : 'none', color: annual ? 'var(--sg-ink)' : 'var(--sg-ink3)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s', display: 'flex', alignItems: 'center', gap: 7 }}>
            {t('toggleAnnual')}
            <span style={{ fontSize: 11, fontWeight: 800, background: 'var(--sg-ink)', color: 'var(--sg-bg)', padding: '2px 7px', borderRadius: 10 }}>{t('toggleSaveBadge')}</span>
          </button>
        </div>
      </section>

      {/* Plans grid */}
      <section style={{ padding: '0 clamp(16px,4vw,48px) clamp(60px,8vw,100px)' }}>
        <div className="wyb-pricing-grid" style={{ maxWidth: currency === 'INR' ? 1180 : 960, margin: '0 auto', display: 'grid', gridTemplateColumns: `repeat(${visiblePlans.length}, 1fr)`, gap: 16 }}>
          {visiblePlans.map(plan => (
            <PlanCard key={plan.id} plan={plan} annual={annual} currency={currency} loading={loading} onCheckout={handleCheckout} t={t} />
          ))}
        </div>
      </section>

      {/* What does a credit buy? */}
      <section style={{ padding: 'clamp(40px,6vw,80px) clamp(16px,4vw,48px)', borderTop: '1px solid var(--sg-line)' }}>
        <div style={{ maxWidth: 900, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px,100%),1fr))', gap: 40, alignItems: 'start' }}>
          {/* Credit table */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: BRAND, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>{t('creditsBuysEyebrow')}</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(20px,2.5vw,30px)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 20 }}>{t('creditsBuysHeading')}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {CREDIT_TABLE.map(row => {
                const costLabel = row.free
                  ? t('costFree' as any)
                  : t('creditsAmount' as any).replace('{count}', row.cost!).replace(row.cost === '1' ? /credits/ : /$^/, 'credit')
                // Preview-access charges more for game projects — surfaced
                // here as a second line so the flat cost badge above doesn't
                // silently misrepresent what a game preview actually costs.
                const gameNote = row.actionKey === 'creditActionPreviewAccess'
                  ? t('creditActionPreviewAccessGameNote' as any).replace('{count}', String(PREVIEW_ACCESS_GAME_COST))
                  : null
                return (
                  <div key={row.actionKey} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '11px 14px', background: 'var(--sg-card)', borderRadius: 9 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 16 }}>{row.icon}</span>
                        <span style={{ fontSize: 13, color: 'var(--sg-ink2)' }}>{t(row.actionKey as any)}</span>
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: BRAND, whiteSpace: 'nowrap', background: 'var(--sg-soft)', padding: '3px 10px', borderRadius: 20, border: '1px solid var(--sg-soft)' }}>{costLabel}</span>
                    </div>
                    {gameNote ? (
                      <div style={{ fontSize: 11, color: 'var(--sg-ink3)', paddingLeft: 26 }}>{gameNote}</div>
                    ) : null}
                  </div>
                )
              })}
            </div>
            <p style={{ fontSize: 12, color: 'var(--sg-ink3)', marginTop: 14, lineHeight: 1.6 }}>
              {t('creditsRolloverNote')}
            </p>
          </div>

          {/* Top-ups */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sg-warn)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>{t('topupsEyebrow')}</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(20px,2.5vw,30px)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 20 }}>{t('topupsHeading')}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {TOPUPS.map(pack => (
                <div key={pack.key} style={{ position: 'relative', background: 'var(--sg-card)', border: '1px solid var(--sg-line)', borderRadius: 12, padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                  {pack.hasBadge && (
                    <div style={{ position: 'absolute', top: -10, right: 16, background: 'var(--sg-ink)', color: 'var(--sg-bg)', fontSize: 11, fontWeight: 800, padding: '2px 9px', borderRadius: 20 }}>{t('topupBestValue')}</div>
                  )}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--sg-ink)' }}>{pack.credits.toLocaleString()} {t('creditsWord')}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--sg-warn)', background: 'var(--sg-line)', border: '1px solid var(--sg-line)', padding: '2px 7px', borderRadius: 10 }}>{pack.label}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--sg-ink3)' }}>{t(pack.descKey as any)} · {t('neverExpires')}</div>
                  </div>
                  <button
                    onClick={() => handleTopup(pack.key)}
                    disabled={loading === pack.key}
                    style={{ padding: '9px 18px', borderRadius: 9, background: loading === pack.key ? 'var(--sg-bg2)' : 'var(--sg-line)', border: '1px solid var(--sg-line)', color: loading === pack.key ? 'var(--sg-ink3)' : 'var(--sg-warn)', fontSize: 13, fontWeight: 700, cursor: loading === pack.key ? 'not-allowed' : 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {loading === pack.key ? '…' : formatPrice(currency === 'INR' ? pack.priceINR : pack.price, currency)}
                  </button>
                </div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: 'var(--sg-ink3)', marginTop: 14 }}>{t('topupFooterNote')}</p>
          </div>
        </div>
      </section>

      {/* Done-for-you builds — free globally, shown to all visitors */}
      <section style={{ padding: 'clamp(40px,6vw,80px) clamp(16px,4vw,48px)', borderTop: '1px solid var(--sg-line)' }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sg-warn)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>Done For You</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px,3vw,36px)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 12 }}>
              We build it for you
            </h2>
            <p style={{ fontSize: 15, color: 'var(--sg-ink3)', maxWidth: 480, margin: '0 auto' }}>
              Prefer to hand it off? Book a free scoping call — no charge, just a real conversation about your idea.
            </p>
          </div>

          {/* Consultation CTA */}
          <div style={{ background: 'var(--sg-card)', border: '1px solid var(--sg-line)', borderRadius: 16, padding: '24px 28px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', marginBottom: 20 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <span style={{ fontSize: 28 }}>📞</span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--sg-ink)' }}>Free Scoping Call</div>
                  <div style={{ fontSize: 12, color: 'var(--sg-ink3)' }}>15 min · Google Meet · no charge</div>
                </div>
              </div>
              <p style={{ fontSize: 13, color: 'var(--sg-ink3)', margin: 0, maxWidth: 460 }}>Tell us what you need. We scope it and give you a firm quote. Please only book if you&apos;re seriously considering building something — slots are limited and we want to spend them on real projects.</p>
            </div>
            <a href="/setup-call" style={{ flexShrink: 0, padding: '12px 24px', borderRadius: 10, background: 'var(--sg-ink)', color: 'var(--sg-bg)', fontSize: 14, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Book for free →
            </a>
          </div>

          {/* Build tiers */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px,100%), 1fr))', gap: 14 }}>
            {[
              { name: 'Simple Build', price: '$199', delivery: '24 hours', color: 'var(--sg-ink)', icon: '⚡', items: ['Landing pages, portfolios, tools', 'No auth or database required', 'GitHub repo + Vercel deploy', '7-day support'] },
              { name: 'Medium Build', price: '$399', delivery: '3 working days', color: 'var(--sg-ink)', icon: '🔧', badge: 'Most common', items: ['SaaS MVP with auth + database', '3–6 screens, real user accounts', 'GitHub repo + Vercel deploy', '14-day support'] },
              { name: 'Complex Build', price: '$799', delivery: '1 week', color: 'var(--sg-ink)', icon: '🏗️', items: ['Full SaaS with payments + multi-roles', '6+ screens, integrations', 'GitHub repo + Vercel deploy', '30-day support'] },
            ].map(b => (
              <div key={b.name} style={{ position: 'relative', background: 'var(--sg-card)', border: `1px solid ${b.badge ? 'var(--sg-ink)' : 'var(--sg-line)'}`, borderRadius: 14, padding: '20px', borderTop: '3px solid var(--sg-ink)' }}>
                {b.badge && <div style={{ position: 'absolute', top: -11, right: 14, background: 'var(--sg-ink)', color: 'var(--sg-bg)', fontSize: 11, fontWeight: 800, padding: '2px 10px', borderRadius: 20 }}>{b.badge}</div>}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <span style={{ fontSize: 20 }}>{b.icon}</span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: b.color }}>{b.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--sg-ink3)' }}>⏱ {b.delivery}</div>
                  </div>
                  <div style={{ marginLeft: 'auto', fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--sg-ink)' }}>{b.price}</div>
                </div>
                <div style={{ marginBottom: 14 }}>
                  {b.items.map(item => (
                    <div key={item} style={{ display: 'flex', gap: 7, marginBottom: 5 }}>
                      <span style={{ color: b.color, fontSize: 11, flexShrink: 0 }}>✓</span>
                      <span style={{ fontSize: 12, color: 'var(--sg-ink3)' }}>{item}</span>
                    </div>
                  ))}
                </div>
                <a href="/setup-call" style={{ display: 'block', padding: '10px', borderRadius: 8, background: 'transparent', border: '1px solid var(--sg-ink)', color: 'var(--sg-ink)', fontSize: 13, fontWeight: 700, textDecoration: 'none', textAlign: 'center' }}>
                  Book a call →
                </a>
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'center', marginTop: 14 }}>
            <a href="/complexity-guide" style={{ fontSize: 12, color: 'var(--sg-ink3)', textDecoration: 'none' }}>Not sure which tier? See the complexity guide →</a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section style={{ padding: 'clamp(40px,6vw,80px) clamp(16px,4vw,48px)', borderTop: '1px solid var(--sg-line)' }}>
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px,3vw,32px)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 32, textAlign: 'center' }}>{t('faqHeading')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {[
              [t('faq1Q'), t('faq1A')
                .replace('{simple}', String(creditCost('web-build', 'fast', 'small')))
                .replace('{complex}', String(creditCost('web-build', 'default', 'large')))
                .replace('{edit}', String(creditCost('small-edit', 'fast')))],
              [t('faq2Q'), t('faq2A')],
              [t('faq3Q'), t('faq3A')],
              [t('faq4Q'), t('faq4A')],
              [t('faq5Q'), t('faq5A')],
              [t('faq6Q'), t('faq6A')],
            ].map(([q, a], i) => (
              <details key={i} style={{ borderBottom: '1px solid var(--sg-line)', padding: '18px 0' }}>
                <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 700, color: 'var(--sg-ink)', listStyle: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  {q}
                </summary>
                <p style={{ fontSize: 13, color: 'var(--sg-ink3)', lineHeight: 1.7, marginTop: 12, marginBottom: 0 }}>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section style={{ padding: 'clamp(60px,8vw,100px) clamp(16px,4vw,48px)', textAlign: 'center', borderTop: '1px solid var(--sg-line)', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'none', pointerEvents: 'none' }} />
        <div style={{ position: 'relative', maxWidth: 560, margin: '0 auto' }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px,4vw,52px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.05, marginBottom: 16 }}>
            {t('bottomCtaLine1')}<br />
            <span style={{ color: 'var(--sg-hot)' }}>
              {t('bottomCtaLine2')}
            </span>
          </h2>
          <p style={{ fontSize: 15, color: 'var(--sg-ink3)', marginBottom: 28, lineHeight: 1.65 }}>{t('bottomCtaSubtitle')}</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/signup" style={{ padding: '14px 32px', borderRadius: 10, background: BRAND, color: 'var(--sg-on-brand)', fontSize: 15, fontWeight: 700, textDecoration: 'none', boxShadow: '0 4px 24px var(--sg-soft)' }}>
              {t('bottomCtaButton')}
            </Link>
          </div>
          <div style={{ marginTop: 14, fontSize: 12, color: 'var(--sg-ink3)' }}>{t('bottomCtaFooterNote')}</div>
        </div>
      </section>

      {/* Community programs */}
      <section style={{ padding: 'clamp(40px,6vw,80px) clamp(16px,4vw,48px)', borderTop: '1px solid var(--sg-line)', background: currency === 'INR' ? 'var(--sg-soft)' : 'transparent' }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sg-hot)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12 }}>{currency === 'INR' ? t('sectionEyebrowRewards') : t('sectionEyebrowCommunity')}</div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px,3vw,36px)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 10 }}>{currency === 'INR' ? t('headingRewards') : t('headingCommunity')}</h2>
            <p style={{ color: 'var(--sg-ink3)', fontSize: 14, maxWidth: 480, margin: '0 auto' }}>{currency === 'INR' ? t('subtitleRewards') : t('subtitleCommunity')}</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px,100%), 1fr))', gap: 14 }}>
            {[
              { emoji: '🎁', titleKey: 'programReferTitle', descKey: 'programReferDesc', color: BRAND, rewardKey: 'programReferReward', href: '/dashboard' },
              { emoji: '🪙', titleKey: 'programAffiliateTitle', descKey: 'programAffiliateDesc', color: 'var(--sg-ink)', rewardKey: 'programAffiliateReward', href: '/affiliates' },
              { emoji: '📣', titleKey: 'programBuildPublicTitle', descKey: 'programBuildPublicDesc', color: 'var(--sg-ink)', rewardKey: 'programBuildPublicReward' },
              { emoji: '💼', titleKey: 'programLinkedInTitle', descKey: 'programLinkedInDesc', color: 'var(--sg-ink)', rewardKey: 'programLinkedInReward' },
              { emoji: '👽', titleKey: 'programRedditTitle', descKey: 'programRedditDesc', color: 'var(--sg-ink)', rewardKey: 'programRedditReward' },
              { emoji: '⭐', titleKey: 'programProductHuntTitle', descKey: 'programProductHuntDesc', color: 'var(--sg-ink)', rewardKey: 'programProductHuntReward' },
              { emoji: '🩸', titleKey: 'programBloodDonorTitle', descKey: 'programBloodDonorDesc', color: 'var(--sg-ink)', rewardKey: 'programBloodDonorReward' },
              { emoji: '♿', titleKey: 'programAccessibilityTitle', descKey: 'programAccessibilityDesc', color: 'var(--sg-ink)', rewardKey: 'programAccessibilityReward' },
            ].map(p => (
              <Link key={p.titleKey} href={'href' in p && p.href ? p.href : '/community-programs'} style={{ textDecoration: 'none', background: 'var(--sg-card)', border: '1px solid var(--sg-line)', borderRadius: 14, padding: '20px', display: 'flex', flexDirection: 'column', gap: 10, transition: 'all 0.15s' }}>
                <div style={{ fontSize: 28 }}>{p.emoji}</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--sg-ink)' }}>{t(p.titleKey as any)}</div>
                <div style={{ fontSize: 12, color: 'var(--sg-ink3)', lineHeight: 1.5, flex: 1 }}>{t(p.descKey as any)}</div>
                <div style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 8, background: 'var(--sg-soft)', color: 'var(--sg-ink)', border: '1px solid var(--sg-line)', alignSelf: 'flex-start' }}>{t(p.rewardKey as any)}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Payment trust strip */}
      <section style={{ padding: '24px clamp(16px,4vw,48px)', borderTop: '1px solid var(--sg-line)', background: 'var(--sg-card)' }}>
        <div style={{ maxWidth: 900, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--sg-hot)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
            <span style={{ fontSize: 12, color: 'var(--sg-ink3)', fontWeight: 600 }}>{t('trustPaymentsSecured')}</span>
            <span style={{ fontSize: 12, color: 'var(--sg-ink2)', fontWeight: 700 }}>Dodo Payments</span>
          </div>
          {[
            { icon: '🔒', labelKey: 'trustSslEncrypted' },
            { icon: '🛡️', labelKey: 'trustPciCompliant' },
            { icon: '↩️', labelKey: 'trustCancelAnytime' },
            { icon: '💳', label: 'Visa · Mastercard · PayPal' },
          ].map(({ icon, labelKey, label }) => (
            <div key={labelKey ?? label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ fontSize: 13 }}>{icon}</span>
              <span style={{ fontSize: 11, color: 'var(--sg-ink3)' }}>{labelKey ? t(labelKey as any) : label}</span>
            </div>
          ))}
        </div>
      </section>


      <style>{`
        
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        details[open] > summary span { transform: rotate(45deg); display: inline-block; }
        details summary::-webkit-details-marker { display: none; }
        @media (max-width: 560px) {
          .wyb-pnav-secondary { display: none !important; }
        }
        @media (max-width: 768px) {
          .wyb-pricing-grid { grid-template-columns: 1fr !important; gap: 12px !important; }
        }
        @media (min-width: 769px) and (max-width: 1024px) {
          .wyb-pricing-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }
      `}</style>
    </div>
  )
}
