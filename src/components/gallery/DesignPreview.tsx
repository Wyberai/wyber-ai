'use client'
import { useEffect, useState } from 'react'
import { EDITOR_PREVIEW_SANDBOX, sandboxPreviewHtml } from '@/lib/preview-sandbox'

// Shows one design running, built by the same server bundler the editor's preview uses (/api/web-bundle) and shown in the same
// locked-down frame (no access to the signed-in session). It builds exactly once for each design that is picked.
// (The browser-only bundler in lib/wyber-preview/engine.ts is not used here: its page cannot start, and the editor's preview
// component rebuilds whenever its translation helper changes, which would keep this page building over and over.)

export default function DesignPreview({ id, files }: { id: string; files: Record<string, { content: string; path: string }> }) {
  const [state, setState] = useState<{ id: string; url: string | null; error: string | null }>({ id: '', url: null, error: null })

  useEffect(() => {
    let live = true
    let made: string | null = null
    const body: Record<string, string> = {}
    for (const [p, f] of Object.entries(files)) body[p] = f.content
    fetch('/api/web-bundle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: body, projectId: `gallery-${id}` }) })
      .then(async r => {
        const j = await r.json().catch(() => ({})) as { html?: string; error?: string }
        if (!j.html) throw new Error(j.error || 'It could not be built.')
        made = URL.createObjectURL(new Blob([sandboxPreviewHtml(j.html, `gallery-${id}`, { relayErrors: false })], { type: 'text/html' }))
        if (live) setState({ id, url: made, error: null })
        else URL.revokeObjectURL(made)
      })
      .catch(e => { if (live) setState({ id, url: null, error: String(e?.message ?? e).slice(0, 200) }) })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const ready = state.id === id
  if (ready && state.url) return <iframe title="Design preview" src={state.url} sandbox={EDITOR_PREVIEW_SANDBOX} style={{ width: '100%', height: '100%', border: 0, background: '#fff' }} />
  return <div style={{ padding: 24, color: ready && state.error ? '#f87171' : '#8797ab', fontSize: 13 }}>{ready && state.error ? `This design could not be shown: ${state.error}` : 'Loading the preview…'}</div>
}
