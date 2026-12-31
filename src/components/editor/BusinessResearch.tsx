'use client'
// "Look up my business first": shown before the first build. Off unless NEXT_PUBLIC_RESEARCH=on.
import { useState } from 'react'
import { MAX_ABOUT } from '@/lib/business-research'

export function BusinessResearch({ onUse }: { onUse: (text: string) => void }) {
  const [about, setAbout] = useState('')
  const [brief, setBrief] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async () => {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/assist/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ about }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'The look-up did not finish.')
      setBrief(data.brief)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The look-up did not finish.')
    } finally { setBusy(false) }
  }

  const box = { width: '100%', boxSizing: 'border-box', padding: 6, borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'inherit', font: 'inherit' } as const
  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'inherit', cursor: 'pointer', fontSize: 12, padding: '3px 9px', marginTop: 4 } as const
  return (
    <details style={{ margin: '6px 10px 0', fontSize: 12, color: 'var(--ide-text2)' }}>
      <summary style={{ cursor: 'pointer' }}>Look up my business first</summary>
      <input value={about} maxLength={MAX_ABOUT} onChange={e => setAbout(e.target.value)} aria-label="Business name and town, or website" placeholder="Business name and town, or website" style={{ ...box, marginTop: 6 }} />
      <button type="button" style={button} disabled={busy || about.trim().length < 5} onClick={run}>{busy ? 'Searching…' : 'Look it up'}</button>
      {error && <div role="alert" style={{ marginTop: 4 }}>{error}</div>}
      {brief && (
        <>
          <div style={{ marginTop: 6 }}>Check these, and remove anything that is wrong or not yours.</div>
          <textarea value={brief} onChange={e => setBrief(e.target.value)} rows={8} aria-label="What was found" style={{ ...box, marginTop: 4 }} />
          <button type="button" style={button} onClick={() => { onUse(`Build for my business using these facts:\n${brief}`); setBrief('') }}>Use in my request</button>
        </>
      )}
    </details>
  )
}
