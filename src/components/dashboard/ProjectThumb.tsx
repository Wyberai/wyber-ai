'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EDITOR_PREVIEW_SANDBOX, sandboxPreviewHtml } from '@/lib/preview-sandbox'
import { thumbIsFresh } from '@/lib/project-thumb'

// The home page of a project on its dashboard card.
//  1. A saved picture, when there is one that no later edit has made old: instant, and nothing runs.
//  2. Otherwise the page itself, small and live, built when the card scrolls into view (a few at a time), while the server
//     takes and saves a picture for next time (one at a time, and only a handful per visit).
// If neither works, the card keeps what it showed before (the first letter).

const WIDTH = 1280
const HEIGHT = 800
let running = 0
const waiting: Array<() => void> = []
const next = () => { running = Math.max(0, running - 1); const go = waiting.shift(); if (go) { running++; go() } }
const take = (go: () => void) => { if (running < 3) { running++; go() } else waiting.push(go) }

let saving = false
let savedThisVisit = 0
const saveQueue: Array<() => Promise<void>> = []
const pump = async () => {
  if (saving) return
  const job = saveQueue.shift()
  if (!job) return
  saving = true
  try { await job() } finally { saving = false; void pump() }
}
const enqueueSave = (job: () => Promise<void>) => { if (savedThisVisit >= 8) return; savedThisVisit++; saveQueue.push(job); void pump() }

export default function ProjectThumb({ id, updatedAt, thumbnailUrl, fallback }: { id: string; updatedAt?: string; thumbnailUrl?: string | null; fallback: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [scale, setScale] = useState(0.2)
  const [seen, setSeen] = useState(false)
  const fresh = thumbIsFresh(thumbnailUrl, updatedAt)

  useEffect(() => {
    const el = box.current
    if (!el) return
    setScale(el.clientWidth / WIDTH || 0.2)
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '120px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Take the picture for next time.
  useEffect(() => {
    if (!seen || fresh || saved) return
    let live = true
    enqueueSave(async () => {
      try {
        const r = await fetch(`/api/projects/${id}/thumbnail`, { method: 'POST' })
        const j = r.ok ? (await r.json()) as { url?: string } : null
        if (live && j?.url) setSaved(j.url)
      } catch { /* the live page keeps showing */ }
    })
    return () => { live = false }
  }, [seen, fresh, saved, id, updatedAt])

  // The live page, only while there is no usable picture.
  useEffect(() => {
    if (!seen || fresh || saved) return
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
  }, [seen, fresh, saved, id, updatedAt])

  const picture = saved ?? (fresh ? thumbnailUrl : null)
  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />
      ) : (
        <>
          {!src && fallback}
          {src && (
            <iframe title="" aria-hidden="true" tabIndex={-1} src={src} sandbox={EDITOR_PREVIEW_SANDBOX} scrolling="no"
              style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT, border: 0, background: '#fff', transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none' }} />
          )}
        </>
      )}
    </div>
  )
}
