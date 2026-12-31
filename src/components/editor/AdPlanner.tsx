'use client'
// Drafts search ads and saves them as a file for Google Ads Editor. Off unless NEXT_PUBLIC_AD_PLAN=on.
import { useState } from 'react'
import { adsEditorCsv, type AdPlan } from '@/lib/ad-plan'

export const AD_PLAN_ON = process.env.NEXT_PUBLIC_AD_PLAN === 'on'

export function AdPlanner() {
  const [about, setAbout] = useState('')
  const [url, setUrl] = useState('')
  const [budget, setBudget] = useState(0)
  const [plan, setPlan] = useState<AdPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const draft = async () => {
    setBusy(true); setSaid('')
    const data = await fetch('/api/assist/ad-plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ about }) }).then(r => r.json()).catch(() => ({ error: 'Could not reach the server.' }))
    if (data.plan) { setPlan(data.plan); setBudget(data.plan.dailyBudget) } else setSaid(String(data.error))
    setBusy(false)
  }
  const save = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(['\ufeff' + adsEditorCsv(plan!, url, budget)], { type: 'text/csv' }))
    link.download = 'google-ads.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }
  const field = { display: 'block', width: '100%', boxSizing: 'border-box' } as const
  return (
    <details className="wy-form" style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <summary>Draft Google search ads</summary>
      <label style={{ display: 'block', marginTop: 6 }}>What you sell, where, and to whom<textarea value={about} onChange={e => setAbout(e.target.value)} rows={3} style={field} /></label>
      <button type="button" onClick={draft} disabled={busy || about.trim().length < 10}>{busy ? 'Drafting…' : 'Draft'}</button>
      {said && <p role="alert">{said}</p>}
      {plan && <>
        <p><strong>{plan.campaign}</strong></p>
        <p>{plan.headlines.join(' · ')}</p>
        <p>{plan.descriptions.join(' ')}</p>
        <p style={{ color: 'var(--ide-text3)' }}>Search words: {plan.keywords.join(', ')}</p>
        <label style={{ display: 'block' }}>Your page address<input type="url" value={url} onChange={e => setUrl(e.target.value)} style={field} /></label>
        <label style={{ display: 'block' }}>Daily budget, in your ad account&apos;s currency<input type="number" min={0} value={budget} onChange={e => setBudget(Number(e.target.value))} style={field} /></label>
        <button type="button" onClick={save} disabled={!/^https?:\/\/.+\..+/.test(url) || budget <= 0}>Save file for Google Ads Editor</button>
        <p style={{ color: 'var(--ide-text3)' }}>Everything in it is paused. Import it, check it, then switch it on yourself. Google bills you directly.</p>
      </>}
    </details>
  )
}
