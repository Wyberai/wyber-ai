'use client'
import { useState, useEffect } from 'react'
import { track } from '@/lib/track'
import { TOPUP_PACKS } from '@/lib/plans'

type Currency = 'USD' | 'INR'

interface PlanConfig {
  id: string
  name: string
  monthlyPrice: string
  annualPrice: string
  annualTotal: string
  annualSavings: string
  savingsPct: string
  credits: string
  dailyDrip: string
  monthlyKey: string
  annualKey: string
  color: string
  highlight?: boolean
  perks: string[]
}

const PLANS_USD: PlanConfig[] = [
  {
    id: 'starter',
    name: 'Starter',
    monthlyPrice: '$29/mo',
    annualPrice: '$23/mo',
    annualTotal: 'billed $276/yr',
    annualSavings: 'Save $72/yr',
    savingsPct: '20%',
    credits: '450 credits/mo',
    dailyDrip: '6 daily',
    monthlyKey: 'starter_monthly',
    annualKey: 'starter_annual',
    color: 'var(--app-ok)',
    perks: ['~5 full builds/mo', 'All project types', 'Deploy + GitHub free'],
  },
  {
    id: 'builder',
    name: 'Builder',
    monthlyPrice: '$79/mo',
    annualPrice: '$63/mo',
    annualTotal: 'billed $756/yr',
    annualSavings: 'Save $192/yr',
    savingsPct: '20%',
    credits: '1,500 credits/mo',
    dailyDrip: '20 daily',
    monthlyKey: 'builder_monthly',
    annualKey: 'builder_annual',
    color: 'var(--app-accent)',
    highlight: true,
    perks: ['~16 full builds/mo', 'WyberCode 1.0 Max (priority)', 'Everything in Starter'],
  },
]

const PLANS_INR: PlanConfig[] = [
  {
    id: 'spark',
    name: 'Spark',
    monthlyPrice: '₹499/mo',
    annualPrice: '₹399/mo',
    annualTotal: 'billed ₹4,788/yr',
    annualSavings: 'Save ₹1,200/yr',
    savingsPct: '20%',
    credits: '150 credits/mo',
    dailyDrip: '2 daily',
    monthlyKey: 'spark_monthly',
    annualKey: 'spark_annual',
    color: 'var(--app-warn)',
    perks: ['~1–2 builds/mo', 'All project types', 'Deploy + GitHub free'],
  },
  {
    id: 'starter_inr',
    name: 'Starter',
    monthlyPrice: '₹1,499/mo',
    annualPrice: '₹1,199/mo',
    annualTotal: 'billed ₹14,388/yr',
    annualSavings: 'Save ₹3,600/yr',
    savingsPct: '20%',
    credits: '450 credits/mo',
    dailyDrip: '6 daily',
    monthlyKey: 'starter_monthly',
    annualKey: 'starter_annual',
    color: 'var(--app-accent)',
    highlight: true,
    perks: ['~5 full builds/mo', 'WyberCode 1.0 Max (priority)', 'Everything in Spark'],
  },
]

interface TopupConfig {
  key: string
  credits: number
  price: string
  label: string
  desc: string
  badge?: boolean
}

// Same numbers as the pricing page's top-up section (lib/i18n/dict/pricing.ts
// topupDescBoost/Power/Studio) — one-time, no subscription. This is the
// low-commitment option for the out-of-credits moment: someone mid-build who
// just wants to finish, not sign up for a year.
const TOPUPS_USD: TopupConfig[] = [
  { key: 'topup_200', credits: TOPUP_PACKS[0].credits, price: '$19', label: 'Boost', desc: '~1 web build' },
  { key: 'topup_600', credits: TOPUP_PACKS[1].credits, price: '$49', label: 'Power', desc: '~3 web builds' },
  { key: 'topup_2000', credits: TOPUP_PACKS[2].credits, price: '$99', label: 'Studio', desc: '~5 web builds', badge: true },
]
const TOPUPS_INR: TopupConfig[] = [
  { key: 'topup_200', credits: TOPUP_PACKS[0].credits, price: '₹399', label: 'Boost', desc: '~1 web build' },
  { key: 'topup_600', credits: TOPUP_PACKS[1].credits, price: '₹999', label: 'Power', desc: '~3 web builds' },
  { key: 'topup_2000', credits: TOPUP_PACKS[2].credits, price: '₹1,999', label: 'Studio', desc: '~5 web builds', badge: true },
]

// Countdown resets every time the modal is first opened in a session.
// Stored in sessionStorage (not localStorage) so it's always fresh each visit.
const TIMER_KEY = 'wy_upgrade_offer_session_v3'
const OFFER_MS = 15 * 60 * 1000 // 15 minutes — tight urgency window

function useOfferCountdown() {
  const [timeLeft, setTimeLeft] = useState('')
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    let startStr = sessionStorage.getItem(TIMER_KEY)
    if (!startStr) {
      startStr = String(Date.now())
      sessionStorage.setItem(TIMER_KEY, startStr)
    }
    const endTs = parseInt(startStr, 10) + OFFER_MS

    const tick = () => {
      const remaining = endTs - Date.now()
      if (remaining <= 0) { setExpired(true); setTimeLeft(''); return }
      const m = Math.floor(remaining / 60000)
      const s = Math.floor((remaining % 60000) / 1000)
      setTimeLeft(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  return { timeLeft, expired }
}

export interface NextFeatureSuggestion {
  title: string
  description: string
  estimatedCredits: number
}

export function UpgradeModal({ open, onClose, currency, trigger = 'out-of-credits', currentPlan, projectName, suggestions, suggestionsLoading }: {
  open: boolean
  onClose: () => void
  currency: Currency
  /** 'low-credit' is the proactive version of 'out-of-credits' — shown BEFORE
   * a message actually fails, when the balance is getting low, so the same
   * pricing + next-feature-suggestions layout applies with a softer header.
   * 'publish-locked' is the free holiday build asking to go online: the same
   * pay-once-first layout. */
  trigger?: 'nudge' | 'out-of-credits' | 'low-credit' | 'publish-locked'
  /** The plan the viewer is already on — never worth showing as an "upgrade". */
  currentPlan?: string
  /** For the suggestions section header — "Based on 'RJ Finserv', you'll..." */
  projectName?: string
  /** AI-generated, project-specific "what you'll probably build next" — see
   * /api/credits/next-feature-suggestions. Undefined/empty renders nothing;
   * this is a decoration on top of the normal pricing, never a blocker. */
  suggestions?: NextFeatureSuggestion[]
  suggestionsLoading?: boolean
}) {
  const [loading, setLoading] = useState<string | null>(null)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [showMonthly, setShowMonthly] = useState(false)
  const { timeLeft, expired } = useOfferCountdown()
  // Never re-offer the plan someone is already paying for — most relevant for
  // Spark, the recurring re-subscribe case (a customer who tops out on Spark
  // and re-buys it instead of moving to a top-up or a higher tier).
  const plans = (currency === 'INR' ? PLANS_INR : PLANS_USD).filter(p => p.id !== currentPlan)
  const topups = currency === 'INR' ? TOPUPS_INR : TOPUPS_USD
  const isLocked = trigger === 'publish-locked'
  const isOutOfCredits = trigger === 'out-of-credits' || trigger === 'low-credit' || isLocked
  const isLowCredit = trigger === 'low-credit'

  if (!open) return null

  const runCheckout = async (planKey: string, billing: 'annual' | 'monthly' | 'topup') => {
    setLoading(planKey)
    setCheckoutError(null)
    track('editor_upgrade_modal_plan_clicked', { planKey, currency, billing })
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
        setCheckoutError(d.error || 'Could not start checkout. Please try again or contact support.')
        track('editor_upgrade_modal_checkout_failed', { planKey, currency, billing, error: d.error || 'no_url' })
      }
    } catch (err) {
      tab?.close()
      setCheckoutError('Could not start checkout. Please try again or contact support.')
      track('editor_upgrade_modal_checkout_failed', { planKey, currency, billing, error: String(err) })
    } finally {
      setLoading(null)
    }
  }

  const startCheckout = (planKey: string, _plan: PlanConfig, billing: 'annual' | 'monthly') => runCheckout(planKey, billing)
  const startTopupCheckout = (topupKey: string) => runCheckout(topupKey, 'topup')

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'color-mix(in srgb, var(--app-bg) 80%, transparent)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--app-surface)',
          border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)',
          borderRadius: 20,
          padding: '28px 24px',
          width: '100%',
          maxWidth: 520,
          maxHeight: '92vh',
          overflowY: 'auto',
          position: 'relative',
        }}
      >
        {/* Close */}
        <button
          onClick={onClose}
          style={{
            position: 'absolute', top: 14, right: 14,
            background: 'none', border: 'none', color: 'var(--app-text-3)',
            cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: 4,
          }}
        >×</button>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--app-warn)', textTransform: 'uppercase', marginBottom: 8 }}>
            {isLocked ? 'ONE PAYMENT TO GO LIVE' : isLowCredit ? 'RUNNING LOW ON CREDITS' : isOutOfCredits ? "YOU'VE RUN OUT OF CREDITS" : 'ANNUAL PLAN — SAVE 20%'}
          </div>
          <h2 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--app-text)', fontFamily: 'var(--font-display)' }}>
            {isLocked ? 'Your app is ready.' : isOutOfCredits ? 'Keep building.' : 'Lock in your annual rate.'}
          </h2>

          {isOutOfCredits ? (
            <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--app-text-3)' }}>{isLocked ? 'You made it with the free holiday build. Any top-up or plan unlocks publish, download and share. Once you have paid, close this and press the button again.' : isLowCredit ? "Top up now so your next message doesn't get blocked." : 'Top up in seconds, or subscribe for ongoing credits.'}</p>
          ) : (
            <>
              {/* Countdown */}
              {!expired && timeLeft ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 12, padding: '6px 14px', borderRadius: 20, background: 'rgba(249,115,22,0.12)', border: '1px solid rgba(249,115,22,0.35)' }}>
                  <span style={{ fontSize: 10, color: 'var(--app-warn)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Annual price locks in</span>
                  <span style={{ fontSize: 14, color: 'var(--app-warn)', fontWeight: 800, fontVariantNumeric: 'tabular-nums', fontFamily: 'monospace', minWidth: 42 }}>{timeLeft}</span>
                </div>
              ) : (
                <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--app-text-3)' }}>Annual billing. Cancel any time.</p>
              )}

              {/* Social proof */}
              <div style={{ marginTop: 10, fontSize: 11, color: 'var(--app-text-3)' }}>
                <span style={{ color: 'var(--app-ok)', fontWeight: 700 }}>●</span> {currency === 'INR' ? '120+ builders' : '200+ builders'} upgraded to annual this month
              </div>
            </>
          )}
        </div>

        {/* Contextual "what you'll build next" — the actual point of this
            change: a customer maxing out mid-build isn't just told a price,
            they're shown what their OWN project plausibly needs next (from
            /api/credits/next-feature-suggestions, grounded in their real
            files) so the upgrade is framed around their roadmap, not a
            generic paywall. Renders nothing if there's nothing to show — this
            is a decoration on the real pricing below, never a blocker. */}
        {isOutOfCredits && (suggestionsLoading || (suggestions && suggestions.length > 0)) && (
          <div style={{ marginBottom: 18, padding: '12px 14px', borderRadius: 12, background: 'rgba(124,58,237,0.06)', border: '1px solid rgba(124,58,237,0.22)' }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--app-violet)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 9 }}>
              Based on {projectName ? `"${projectName}"` : 'what you’re building'}, you’ll probably want next
            </div>
            {suggestionsLoading ? (
              <div style={{ fontSize: 12, color: 'var(--app-text-3)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ animation: 'wy-upgrade-spin 0.8s linear infinite', display: 'inline-block' }}>⟳</span> Looking at your project…
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {suggestions!.map((s, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--app-text)' }}>{s.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--app-text-2)', marginTop: 2, lineHeight: 1.4 }}>{s.description}</div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-ok)', whiteSpace: 'nowrap', padding: '3px 8px', borderRadius: 20, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.25)', flexShrink: 0 }}>~{s.estimatedCredits}cr</span>
                  </div>
                ))}
              </div>
            )}
            <style>{`@keyframes wy-upgrade-spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
          </div>
        )}

        {/* Quick top-up — lead option when blocked mid-build. One-time, no
            subscription: the highest-intent moment shouldn't force a year-long
            commitment on someone who just wants to finish the thing they're
            building right now. */}
        {isOutOfCredits && (
          <div style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              {topups.map(tu => {
                const isLoading = loading === tu.key
                return (
                  <button
                    key={tu.key}
                    onClick={() => startTopupCheckout(tu.key)}
                    disabled={!!loading}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      position: 'relative',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                      padding: '14px 8px',
                      borderRadius: 12,
                      border: tu.badge ? '1px solid rgba(14,165,233,0.5)' : '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)',
                      background: isLoading ? 'var(--app-raised)' : tu.badge ? 'color-mix(in srgb, var(--app-accent) 8%, var(--app-surface))' : 'var(--app-surface)',
                      cursor: loading ? 'not-allowed' : 'pointer',
                      fontFamily: 'inherit',
                      boxShadow: tu.badge ? '0 0 24px rgba(14,165,233,0.1)' : 'none',
                    }}
                  >
                    {tu.badge && (
                      <div style={{ position: 'absolute', top: -9, left: '50%', transform: 'translateX(-50%)', background: 'linear-gradient(90deg,var(--app-accent),var(--app-violet))', color: 'var(--app-on-solid)', fontSize: 8, fontWeight: 800, padding: '2px 9px', borderRadius: 20, letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>BEST VALUE</div>
                    )}
                    <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{tu.label}</span>
                    <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--app-text)', letterSpacing: '-0.02em' }}>{isLoading ? '…' : tu.price}</span>
                    <span style={{ fontSize: 10, color: 'var(--app-ok)', fontWeight: 700 }}>{tu.credits} credits</span>
                    <span style={{ fontSize: 9, color: 'var(--app-text-3)' }}>{tu.desc}</span>
                  </button>
                )
              })}
            </div>
            <div style={{ textAlign: 'center', fontSize: 10.5, color: 'var(--app-text-3)', marginTop: 8 }}>One-time payment · Credits never expire</div>
          </div>
        )}

        {isOutOfCredits && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 14px' }}>
            <div style={{ flex: 1, height: 1, background: 'color-mix(in srgb, var(--app-text) 8%, transparent)' }} />
            <span style={{ fontSize: 10, color: 'var(--app-text-3)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>or subscribe for ongoing credits</span>
            <div style={{ flex: 1, height: 1, background: 'color-mix(in srgb, var(--app-text) 8%, transparent)' }} />
          </div>
        )}

        {/* Plan cards — annual pricing shown by default */}
        {/* Side by side when there is room, one above the other on a phone. */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 10 }}>
          {plans.map(plan => {
            const planKey = plan.annualKey
            const isLoading = loading === planKey
            return (
              <div
                key={plan.id}
                style={{
                  flex: '1 1 200px',
                  minWidth: 0,
                  background: plan.highlight ? 'color-mix(in srgb, var(--app-accent) 8%, var(--app-surface))' : 'var(--app-surface)',
                  border: `1px solid ${plan.highlight ? 'rgba(14,165,233,0.5)' : 'color-mix(in srgb, var(--app-text) 8%, transparent)'}`,
                  borderRadius: 14,
                  padding: '18px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  position: 'relative',
                  boxShadow: plan.highlight ? '0 0 30px rgba(14,165,233,0.1)' : 'none',
                }}
              >
                {plan.highlight && (
                  <div style={{
                    position: 'absolute', top: -10, left: '50%', transform: 'translateX(-50%)',
                    background: 'linear-gradient(90deg,var(--app-accent),var(--app-violet))',
                    color: 'var(--app-on-solid)',
                    fontSize: 9, fontWeight: 800, padding: '3px 12px', borderRadius: 20,
                    letterSpacing: '0.08em', whiteSpace: 'nowrap',
                  }}>BEST VALUE</div>
                )}

                <div style={{ fontSize: 11, fontWeight: 700, color: plan.color, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>{plan.name}</div>

                {/* Price — annual with monthly strikethrough */}
                <div style={{ marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: 'var(--app-text-3)', textDecoration: 'line-through', marginRight: 6 }}>{plan.monthlyPrice}</span>
                  <span style={{ fontSize: 22, fontWeight: 800, color: 'var(--app-text)', letterSpacing: '-0.03em', fontFamily: 'var(--font-display)' }}>
                    {plan.annualPrice}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 10 }}>
                  <span style={{ fontSize: 10, color: 'var(--app-text-3)' }}>{plan.annualTotal}</span>
                  <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 7px', borderRadius: 20, background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.25)', color: 'var(--app-ok)' }}>{plan.annualSavings}</span>
                </div>

                <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', color: 'var(--app-ok)' }}>{plan.credits}</span>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20, background: `color-mix(in srgb, ${plan.color} 7%, transparent)`, border: `1px solid color-mix(in srgb, ${plan.color} 19%, transparent)`, color: plan.color }}>{plan.dailyDrip}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 14 }}>
                  {plan.perks.map(p => (
                    <div key={p} style={{ display: 'flex', alignItems: 'flex-start', gap: 5, fontSize: 11, color: 'var(--app-text-2)' }}>
                      <svg width="10" height="10" viewBox="0 0 12 12" style={{ flexShrink: 0, marginTop: 2 }}><path d="M2 6l3 3 5-5" stroke="var(--app-ok)" strokeWidth="1.8" strokeLinecap="round" fill="none" /></svg>
                      {p}
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => startCheckout(planKey, plan, 'annual')}
                  disabled={!!loading}
                  style={{
                    width: '100%', padding: '12px 0', borderRadius: 9,
                    background: isLoading
                      ? 'var(--app-raised)'
                      : plan.highlight
                        ? 'linear-gradient(135deg,var(--app-accent),var(--app-violet))'
                        : 'color-mix(in srgb, var(--app-text) 7%, transparent)',
                    border: plan.highlight ? 'none' : '1px solid color-mix(in srgb, var(--app-text) 12%, transparent)',
                    color: isLoading ? 'var(--app-text-3)' : plan.highlight ? 'var(--app-on-solid)' : 'var(--app-text)',
                    fontSize: 13, fontWeight: 700, cursor: isLoading ? 'not-allowed' : 'pointer',
                    fontFamily: 'inherit',
                    boxShadow: plan.highlight && !isLoading ? '0 4px 24px rgba(14,165,233,0.35)' : 'none',
                    transition: 'all 0.15s',
                    marginTop: 'auto',
                    letterSpacing: '-0.01em',
                  }}
                >
                  {isLoading ? 'Redirecting…' : `Get ${plan.name} Annual →`}
                </button>
              </div>
            )
          })}
        </div>

        {checkoutError && (
          <div style={{ marginTop: 8, padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.08)', fontSize: 11.5, color: 'var(--app-bad)', textAlign: 'center' }}>
            {checkoutError}
          </div>
        )}

        {/* Monthly fallback — hidden by default, shown on demand */}
        {showMonthly && (
          <div style={{ marginTop: 8, padding: '12px 14px', borderRadius: 10, background: 'var(--app-surface)', border: '1px solid color-mix(in srgb, var(--app-text) 7%, transparent)' }}>
            <div style={{ fontSize: 11, color: 'var(--app-text-3)', marginBottom: 8 }}>Monthly billing (no savings)</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {plans.map(plan => (
                <button
                  key={plan.id}
                  onClick={() => startCheckout(plan.monthlyKey, plan, 'monthly')}
                  disabled={!!loading}
                  style={{ flex: 1, padding: '8px 0', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'transparent', color: 'var(--app-text-2)', fontSize: 12, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}
                >
                  {loading === plan.monthlyKey ? 'Redirecting…' : `${plan.name} ${plan.monthlyPrice}`}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{ textAlign: 'center', marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
          <div style={{ fontSize: 11, color: 'var(--app-text-3)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <svg width="10" height="10" viewBox="0 0 12 12"><path d="M6 1a5 5 0 100 10A5 5 0 006 1zm0 1.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zm0 1v2.25l1.5 1" stroke="var(--app-text-3)" strokeWidth="1.2" strokeLinecap="round" fill="none"/></svg>
            30-day money-back guarantee · Cancel any time
          </div>
          <button
            onClick={() => { setShowMonthly(v => !v); track('editor_upgrade_modal_monthly_toggle') }}
            style={{ fontSize: 11, color: 'var(--app-text-3)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = 'var(--app-text-3)' }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'var(--app-text-3)' }}
          >
            {showMonthly ? 'Hide monthly options' : 'Need to pay month-to-month instead? →'}
          </button>
        </div>
      </div>
    </div>
  )
}
