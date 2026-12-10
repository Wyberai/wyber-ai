'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EDITOR_PREVIEW_SANDBOX, sandboxPreviewHtml } from '@/lib/preview-sandbox'

// The home page of a project, small, on its dashboard card. It is built only when the card scrolls into view, a few at a time, so a long list
// of projects does not slow the page. If it cannot be shown, the card keeps what it showed before (a picture or the first letter).

const WIDTH = 1280
const HEIGHT = 800
let running = 0
const waiting: Array<() => void> = []
const next = () => { running = Math.max(0, running - 1); const go = waiting.shift(); if (go) { running++; go() } }
const take = (go: () => void) => { if (running < 3) { running++; go() } else waiting.push(go) }

export default function ProjectThumb({ id, updatedAt, fallback }: { id: string; updatedAt?: string; fallback: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [scale, setScale] = useState(0.2)
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el) return
    setScale(el.clientWidth / WIDTH || 0.2)
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '120px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!seen) return
    let live = true
    let made: string | null = null
    let finished = false
    const done = () => { if (!finished) { finished = true; next() } }
    take(() => {
      fetch(`/api/projects/${id}/card-preview?v=${encodeURIComponent(updatedAt ?? '')}`)
        .then(r => (r.ok ? r.json() : null))
        .then((j: { html?: string } | null) => {
          if (!j?.html || !live) return
          made = URL.createObjectURL(new Blob([sandboxPreviewHtml(j.html, `card-${id}`, { relayErrors: false })], { type: 'text/html' }))
          setSrc(made)
        })
        .catch(() => {})
        .finally(done)
    })
    return () => { live = false; if (made) URL.revokeObjectURL(made); done() }
  }, [seen, id, updatedAt])

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {!src && fallback}
      {src && (
        <iframe title="" aria-hidden="true" tabIndex={-1} src={src} sandbox={EDITOR_PREVIEW_SANDBOX} scrolling="no"
          style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT, border: 0, background: '#fff', transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none' }} />
      )}
    </div>
  )
}
