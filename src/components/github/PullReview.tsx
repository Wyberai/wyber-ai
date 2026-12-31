'use client'
// Ask for a pull request to be read for mistakes. Off unless NEXT_PUBLIC_PULL_REVIEW=on.
import { useState } from 'react'

export function PullReview({ projectId }: { projectId: string }) {
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ findings: { file: string; problem: string }[]; partial: boolean } | null>(null)

  const run = async () => {
    setBusy(true); setError(''); setResult(null)
    try {
      const res = await fetch('/api/github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'review_pull', projectId, headSha: number }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'The review did not finish.')
      setResult(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The review did not finish.')
    } finally { setBusy(false) }
  }

  return (
    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
      <label>Read a pull request for mistakes, number <input inputMode="numeric" value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, ''))} style={{ width: 64 }} /></label>{' '}
      <button type="button" className="btn" disabled={busy || !number} onClick={run}>{busy ? 'Reading…' : 'Review'}</button>
      {error && <div role="alert" style={{ marginTop: 6 }}>{error}</div>}
      {result && !result.findings.length && <div style={{ marginTop: 6 }}>No mistakes found{result.partial ? ' in the part that was read' : ''}.</div>}
      {result?.findings.map((f, i) => <div key={i} style={{ marginTop: 6 }}><strong>{f.file}</strong>: {f.problem}</div>)}
      {result?.partial && result.findings.length > 0 && <div style={{ marginTop: 6 }}>The change was too large to read in full.</div>}
    </div>
  )
}
