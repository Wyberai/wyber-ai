'use client'
// Try a database change on the live data and keep none of it. Off unless NEXT_PUBLIC_DATA_TRY=on.
import { useState } from 'react'

export const DATA_TRY_ON = process.env.NEXT_PUBLIC_DATA_TRY === 'on'

export function TryChange({ projectId }: { projectId: string }) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const run = async () => {
    setBusy(true); setSaid('')
    const data = await fetch('/api/database/rows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, query, trial: true }) }).then(r => r.json()).catch(() => ({ error: 'Could not reach the server.' }))
    setSaid(data.works ? 'It runs on your data as it is now. Nothing was kept.' : String(data.error ?? 'It could not be tried.'))
    setBusy(false)
  }
  return (
    <div className="wy-form" style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <label>Try a database change without keeping it
        <textarea value={query} onChange={e => setQuery(e.target.value)} rows={4} spellCheck={false} style={{ display: 'block', width: '100%', boxSizing: 'border-box', fontFamily: 'var(--font-mono, monospace)' }} />
      </label>
      <button type="button" onClick={run} disabled={busy || !query.trim()}>{busy ? 'Trying…' : 'Try it'}</button>
      <p style={{ margin: '4px 0 0', color: 'var(--ide-text3)' }}>It runs inside a transaction that is undone. Tables are locked while it runs, and counters that number new rows still move.</p>
      {said && <p role="status" style={{ whiteSpace: 'pre-wrap' }}>{said}</p>}
    </div>
  )
}
