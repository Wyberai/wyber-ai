'use client'
// Looks at the published app the way a visitor sees it. Off unless NEXT_PUBLIC_LOOK_CHECK=on.
/* eslint-disable @next/next/no-img-element */
import { useState } from 'react'

export const LOOK_CHECK_ON = process.env.NEXT_PUBLIC_LOOK_CHECK === 'on'

export function LookCheck({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ found?: string; error?: string; pictures?: { width: number; jpeg: string }[] } | null>(null)
  const run = async () => {
    setBusy(true); setResult(null)
    const data = await fetch(`/api/projects/${projectId}/look`, { method: 'POST' }).then(r => r.json()).catch(() => ({ error: 'Could not reach the server.' }))
    setResult(data); setBusy(false)
  }
  return (
    <div className="wy-form" style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" onClick={run} disabled={busy}>{busy ? 'Looking…' : 'Look at my published app'}</button>
      {result && <p role="status" style={{ whiteSpace: 'pre-wrap' }}>{result.error ?? result.found}</p>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        {result?.pictures?.map(p => <img key={p.width} src={`data:image/jpeg;base64,${p.jpeg}`} alt={`Your app at ${p.width} pixels wide`} style={{ width: p.width < 800 ? '30%' : '68%', border: '1px solid var(--ide-border)' }} />)}
      </div>
    </div>
  )
}
