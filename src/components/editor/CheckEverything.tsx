'use client'
// Several helpers at once: one reads the app against what was asked, one looks at the published app, one scans the database rules.
// Each reports on its own as it finishes. Off unless NEXT_PUBLIC_HELPERS=on; each helper also needs its own switch.
import { useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { helperReports, type Helper } from '@/lib/helpers'

export const HELPERS_ON = process.env.NEXT_PUBLIC_HELPERS === 'on'

export function CheckEverything({ projectId, asked }: { projectId: string; asked: string }) {
  const [reports, setReports] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const run = async () => {
    const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const helpers: Helper[] = [
      ...(asked && process.env.NEXT_PUBLIC_ASKED_CHECK === 'on' ? [{ name: 'Against what you asked', call: () => post('/api/review-asked', { request: asked, files: useEditorStore.getState().files }) }] : []),
      ...(process.env.NEXT_PUBLIC_LOOK_CHECK === 'on' ? [{ name: 'Your published app', call: () => post(`/api/projects/${projectId}/look`, {}) }] : []),
      { name: 'Database rules', call: () => post('/api/security/rls-scan', { projectId }) },
    ]
    setBusy(true)
    setReports(Object.fromEntries(helpers.map(h => [h.name, 'Working…'])))
    await helperReports(helpers, (name, said) => setReports(r => ({ ...r, [name]: said })))
    setBusy(false)
  }
  return (
    <div className="wy-form" style={{ padding: '6px 10px', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" onClick={run} disabled={busy}>{busy ? 'Checking…' : 'Check everything'}</button>
      {Object.entries(reports).map(([name, said]) => <p key={name} role="status" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}><strong>{name}:</strong> {said}</p>)}
    </div>
  )
}
