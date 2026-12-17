'use client'
import { useRef, useState } from 'react'
import { takeWithMe, bringBack, type BringBackReport } from '@/lib/exit-package/client'
import { rememberCopyTaken } from '@/lib/day100/path'

// Leave with everything, and come back to it. One button copies the app and its records into a ZIP; the other puts the records
// from such a ZIP back into empty tables of the connected database. Nothing is changed or deleted in a table that has records.
export function ExitReturn({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [busy, setBusy] = useState<'' | 'out' | 'back'>('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [reports, setReports] = useState<BringBackReport[] | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const out = async () => {
    setBusy('out'); setError(''); setReports(null); setMessage('Starting')
    try {
      const { blob, manifest } = await takeWithMe(projectId, projectName, setMessage)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${(projectName || 'my-business').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'my-business'}-business-copy.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
      rememberCopyTaken(projectId)
      const rows = manifest.tables.reduce((n, t) => n + t.rows, 0)
      setMessage(`Saved: your app and ${rows} record${rows === 1 ? '' : 's'} in ${manifest.tables.length} table${manifest.tables.length === 1 ? '' : 's'}. Logins and uploaded files are not in the copy.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'The copy could not be made.'); setMessage('') }
    setBusy('')
  }

  const back = async (file: File | undefined) => {
    if (!file) return
    setBusy('back'); setError(''); setReports(null); setMessage('Starting')
    try {
      const done = await bringBack(projectId, file, setMessage)
      setReports(done.reports)
      const added = done.reports.reduce((n, r) => n + r.added, 0)
      setMessage(added ? `Added ${added} record${added === 1 ? '' : 's'}.` : 'Nothing was added.')
    } catch (e) { setError(e instanceof Error ? e.message : 'The records could not be put back.'); setMessage('') }
    setBusy('')
    if (picker.current) picker.current.value = ''
  }

  const btn = { padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: 'var(--app-text)', fontSize: 12.5, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 } as const
  return (
    <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 14, marginBottom: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--app-text)', marginBottom: 4 }}>Take it with you, bring it back</div>
      <div style={{ fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.5, marginBottom: 10 }}>
        One file with your app and all your records. Import it into any WyberAi project later, or run it yourself. Coming back only adds records to empty tables. It never changes what is already there.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button disabled={!!busy} onClick={out} style={btn}>Take my business with me</button>
        <button disabled={!!busy} onClick={() => picker.current?.click()} style={btn}>Bring my data back</button>
        <input ref={picker} type="file" accept=".zip,application/zip" style={{ display: 'none' }} onChange={e => back(e.target.files?.[0])} />
      </div>
      {(busy || message) && <div role="status" style={{ fontSize: 12, color: 'var(--app-text-3)', marginTop: 10 }}>{message}</div>}
      {error && <div role="alert" style={{ fontSize: 12, color: 'var(--app-bad)', marginTop: 10 }}>{error}</div>}
      {reports && reports.length > 0 && (
        <ul style={{ margin: '10px 0 0', padding: 0, listStyle: 'none', fontSize: 12, color: '#c9c9d6', lineHeight: 1.6 }}>
          {reports.map(r => <li key={r.table}><strong>{r.table}</strong>: {r.added} of {r.wanted}{r.note ? `. ${r.note}` : ''}</li>)}
        </ul>
      )}
    </div>
  )
}
