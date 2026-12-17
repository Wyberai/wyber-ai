'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { AppTopBar } from '@/components/shared/AppTopBar';

const SKY = 'var(--app-accent)'

interface Affiliate {
  id: string
  status: 'pending' | 'approved' | 'rejected' | 'suspended'
  payout_email: string | null
  payout_method: string | null
  applied_at: string
}

export interface Commission {
  id: string
  dodo_event_type: string
  plan_key: string | null
  charge_usd: number
  commission_usd: number
  status: 'pending' | 'paid' | 'reversed'
  created_at: string
}

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  pending: { label: 'Application pending review', color: 'var(--app-warn)' },
  approved: { label: 'Approved — earning commission', color: 'var(--app-ok)' },
  rejected: { label: 'Application not approved', color: 'var(--app-bad)' },
  suspended: { label: 'Suspended', color: 'var(--app-text-2)' },
}

const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: 'var(--app-surface)', border: '1px solid var(--app-line-2)',
  borderRadius: 9, padding: '10px 14px', fontSize: 14, color: 'var(--app-text)', outline: 'none', fontFamily: 'inherit',
}

export function AffiliateClient({ affiliate, commissions, pendingUsd, paidUsd }: { affiliate: Affiliate | null; commissions: Commission[]; pendingUsd: number; paidUsd: number }) {
  const router = useRouter()
  const [applying, setApplying] = useState(false)
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [payoutEmail, setPayoutEmail] = useState(affiliate?.payout_email ?? '')
  const [payoutMethod, setPayoutMethod] = useState(affiliate?.payout_method ?? '')
  const [savingPayout, setSavingPayout] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/referral').then(r => r.json()).then(d => { if (d.code) setCode(d.code) }).catch(() => {})
  }, [])

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000) }

  const apply = async () => {
    setApplying(true)
    const res = await fetch('/api/affiliate/apply', { method: 'POST' })
    if (res.ok) { router.refresh(); showToast('Application submitted') }
    else showToast('Failed to apply — try again')
    setApplying(false)
  }

  const copyLink = () => {
    const link = `https://wyberai.com/signup?ref=${code}`
    navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })
  }

  const savePayoutInfo = async () => {
    setSavingPayout(true)
    const res = await fetch('/api/affiliate/payout-info', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payoutEmail, payoutMethod }),
    })
    if (res.ok) showToast('Payout info saved')
    else showToast('Failed to save')
    setSavingPayout(false)
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', fontFamily: 'var(--font-sans)', color: 'var(--app-text)' }}>
      {toast && (
        <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: 'var(--app-raised)', border: '1px solid #22c55e33', color: 'var(--app-ok)', padding: '12px 20px', borderRadius: 10, fontSize: 13, fontWeight: 600, zIndex: 9999 }}>{toast}</div>
      )}

      <AppTopBar>
      </AppTopBar>

      <div style={{ maxWidth: 700, margin: '0 auto', padding: '40px 32px 80px' }}>
        <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.04em', color: 'var(--app-text)', margin: '0 0 6px' }}>Affiliate dashboard</h1>
        <p style={{ color: 'var(--app-text-3)', fontSize: 14, margin: '0 0 32px' }}>30% recurring commission, for the lifetime of a referred customer&apos;s subscription.</p>

        {!affiliate ? (
          <div style={{ background: 'var(--app-surface)', border: `1px solid color-mix(in srgb, ${SKY} 20%, transparent)`, borderRadius: 14, padding: 28, textAlign: 'center' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--app-text)', marginBottom: 8 }}>Apply to become an affiliate</div>
            <p style={{ fontSize: 13, color: 'var(--app-text-3)', marginBottom: 20, lineHeight: 1.6 }}>Approved applicants earn cash commission on every payment their referrals make. Reviewed within 24 hours.</p>
            <button onClick={apply} disabled={applying} style={{ padding: '10px 26px', borderRadius: 9, background: applying ? 'var(--app-raised)' : SKY, border: 'none', color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{applying ? 'Applying…' : 'Apply now'}</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_LABEL[affiliate.status].color }} />
              <span style={{ fontSize: 13, fontWeight: 600, color: STATUS_LABEL[affiliate.status].color }}>{STATUS_LABEL[affiliate.status].label}</span>
            </div>

            {affiliate.status === 'approved' && code && (
              <div style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 14, padding: 20, marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Your link</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input readOnly value={`wyberai.com/signup?ref=${code}`} style={{ ...inputStyle, flex: 1, color: 'var(--app-text-2)' }} />
                  <button onClick={copyLink} style={{ padding: '10px 18px', borderRadius: 9, background: copied ? 'var(--app-ok)' : SKY, border: 'none', color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{copied ? 'Copied!' : 'Copy'}</button>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 24 }}>
              <div style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 12, padding: 18 }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--app-warn)' }}>${pendingUsd.toFixed(2)}</div>
                <div style={{ fontSize: 11, color: 'var(--app-text-3)', marginTop: 2 }}>Pending payout</div>
              </div>
              <div style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 12, padding: 18 }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--app-text)' }}>${paidUsd.toFixed(2)}</div>
                <div style={{ fontSize: 11, color: 'var(--app-text-3)', marginTop: 2 }}>Paid lifetime</div>
              </div>
            </div>

            {affiliate.status === 'approved' && (
              <div style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 14, padding: 20, marginBottom: 24 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Payout info</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                  <input value={payoutEmail} onChange={e => setPayoutEmail(e.target.value)} placeholder="PayPal / Wise email" style={inputStyle} />
                  <input value={payoutMethod} onChange={e => setPayoutMethod(e.target.value)} placeholder="Method (PayPal, Wise, bank…)" style={inputStyle} />
                </div>
                <button onClick={savePayoutInfo} disabled={savingPayout} style={{ padding: '8px 18px', borderRadius: 9, background: savingPayout ? 'var(--app-raised)' : SKY, border: 'none', color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{savingPayout ? 'Saving…' : 'Save'}</button>
              </div>
            )}

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Commission history</div>
              {commissions.length === 0 ? (
                <p style={{ color: 'var(--app-text-3)', fontSize: 13 }}>No commissions yet — they&apos;ll show up here after a referred signup pays.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {commissions.map(c => (
                    <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 9, fontSize: 13 }}>
                      <div>
                        <span style={{ color: 'var(--app-text)', fontWeight: 600 }}>{c.plan_key || c.dodo_event_type}</span>
                        <span style={{ color: 'var(--app-text-3)', marginLeft: 8 }}>{new Date(c.created_at).toLocaleDateString()}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ color: c.status === 'reversed' ? 'var(--app-bad)' : 'var(--app-ok)', fontWeight: 700 }}>
                          {c.status === 'reversed' ? '−' : '+'}${c.commission_usd.toFixed(2)}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--app-text-3)', textTransform: 'uppercase' }}>{c.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
