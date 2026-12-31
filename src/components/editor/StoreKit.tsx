'use client'
// Off unless NEXT_PUBLIC_STORE_KIT=on.
import { useState } from 'react'
import { useEditorStore } from '@/store/editor'

export const STORE_KIT_ON = process.env.NEXT_PUBLIC_STORE_KIT === 'on'

export function StoreKit({ projectId }: { projectId: string }) {
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const add = async () => {
    setBusy(true); setSaid('')
    const data = await fetch(`/api/projects/${projectId}/store-kit`, { method: 'POST' }).then(r => r.json()).catch(() => ({ error: 'Could not reach the server.' }))
    if (data.written) {
      // The open editor must hold the new files too, or its next save would drop them.
      const files = { ...useEditorStore.getState().files } as Record<string, unknown>
      for (const [path, content] of Object.entries(data.written)) files[path] = { path, content, language: path.endsWith('.json') ? 'json' : path.endsWith('.md') ? 'markdown' : 'yaml' }
      useEditorStore.setState({ files: files as never })
    }
    setSaid(data.written ? 'Added. Push to GitHub, then follow docs/STORE.md.' : String(data.error))
    setBusy(false)
  }
  return (
    <div className="wy-form" style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" onClick={add} disabled={busy}>{busy ? 'Adding…' : 'Set up sending to the app stores'}</button>
      <p style={{ color: 'var(--ide-text3)' }}>Uses your own Apple, Google and Expo accounts. They bill you directly.</p>
      {said && <p role="status">{said}</p>}
    </div>
  )
}
