'use client'
// Who did what to this project. Off unless NEXT_PUBLIC_AUDIT_LOG=on (with AUDIT_LOG=on for the server).
import { useState } from 'react'

export const AUDIT_LOG_ON = process.env.NEXT_PUBLIC_AUDIT_LOG === 'on'

interface Entry { at: string; what: string; detail: string }

export function AuditLog({ projectId }: { projectId: string }) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const load = async () => {
    setError('')
    try {
      const res = await fetch(`/api/projects/${projectId}/audit`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error()
      setEntries(data.entries)
    } catch { setError('The activity log could not be read.') }
  }
  return (
    <div style={{ padding: '8px 14px', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" onClick={load} style={{ background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'inherit', cursor: 'pointer', fontSize: 12, padding: '3px 9px' }}>Activity log</button>
      {error && <div role="alert" style={{ marginTop: 6 }}>{error}</div>}
      {entries && !entries.length && <div style={{ marginTop: 6 }}>Nothing recorded yet.</div>}
      {entries?.map((e, i) => <div key={i} style={{ marginTop: 4 }}>{new Date(e.at).toLocaleString()}: {e.what}{e.detail ? ` (${e.detail})` : ''}</div>)}
    </div>
  )
}
