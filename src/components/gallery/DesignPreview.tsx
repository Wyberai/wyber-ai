'use client'
import { useEffect, useState } from 'react'
import { compileAndPreview } from '@/lib/wyber-preview/engine'

// Shows one design running. It compiles exactly once for each design that is picked, then leaves the page alone.
// (The editor's own preview component recompiles whenever its translation helper changes, which suits a project being edited
// but would keep this page compiling over and over.)
//
// It asks for the direct (blob) page rather than the service-worker page. The service-worker page shows "Building preview…" until
// it is told to reload once the files have arrived, which the editor does and a gallery has no reason to.

export default function DesignPreview({ id, files }: { id: string; files: Record<string, { content: string; path: string }> }) {
  const [state, setState] = useState<{ id: string; url: string | null; error: string | null }>({ id: '', url: null, error: null })

  useEffect(() => {
    let live = true
    let made: string | null = null
    const map: Record<string, string> = {}
    for (const [p, f] of Object.entries(files)) map[p] = f.content
    compileAndPreview(map, `gallery-${id}`, false)
      .then(r => {
        made = r.url
        if (live) setState({ id, url: r.url ?? null, error: r.url ? null : r.error ?? 'It could not be shown.' })
        else if (made?.startsWith('blob:')) URL.revokeObjectURL(made)
      })
      .catch(e => { if (live) setState({ id, url: null, error: String(e).slice(0, 200) }) })
    return () => {
      live = false
      if (made?.startsWith('blob:')) URL.revokeObjectURL(made)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const ready = state.id === id
  if (ready && state.url) return <iframe title="Design preview" src={state.url} sandbox="allow-scripts allow-same-origin" style={{ width: '100%', height: '100%', border: 0, background: '#fff' }} />
  return <div style={{ padding: 24, color: ready && state.error ? '#f87171' : '#8797ab', fontSize: 13 }}>{ready && state.error ? `This design could not be shown: ${state.error}` : 'Loading the preview…'}</div>
}
