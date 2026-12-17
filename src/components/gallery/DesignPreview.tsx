'use client'
import { useEffect, useRef, useState } from 'react'
import { EDITOR_PREVIEW_SANDBOX, sandboxPreviewHtml } from '@/lib/preview-sandbox'
import { paletteCss, type PreviewMode } from '@/lib/component-gallery'

// Shows one design running, built by the same server bundler the editor's preview uses (/api/web-bundle) and shown in the same
// locked-down frame (no access to the signed-in session).
//
// - The built page is kept in memory, so going back to a design, switching light or dark, or changing the palette never builds again.
//   Light/dark and palette are applied as a style override on the built page, so they are instant.
// - The frame is a real device width (phone 390, tablet 820, desktop 1280) and, when the stage is narrower than that, scaled down to fit,
//   so a design is never cropped and never shown at a width it was not made for.
// - A design that does not depend on the screen height grows the frame to its own height (no inner scrollbar, no dead space).
//   Designs that fill the screen (video and scroll stories) get a fixed screen-shaped frame.

export type PreviewDevice = 'phone' | 'tablet' | 'desktop'
export const DEVICE_WIDTH: Record<PreviewDevice, number> = { phone: 390, tablet: 820, desktop: 1280 }

const built = new Map<string, Promise<string>>()
/** Build (or reuse) the page for one design. Safe to call early to warm the next design. */
export function buildDesign(id: string, files: Record<string, { content: string; path: string }>): Promise<string> {
  const have = built.get(id)
  if (have) return have
  const body: Record<string, string> = {}
  for (const [p, f] of Object.entries(files)) body[p] = f.content
  const p = fetch('/api/web-bundle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: body, projectId: `gallery-${id}` }) })
    .then(async r => {
      const j = await r.json().catch(() => ({})) as { html?: string; error?: string }
      if (!j.html) throw new Error(j.error || 'It could not be built.')
      return j.html
    })
  p.catch(() => built.delete(id))
  built.set(id, p)
  return p
}

// Tells the page around the frame how tall the design is.
const MEASURE = `<script>(function(){var last=0;function m(){var r=document.querySelector('main');var c=r&&r.firstElementChild;if(!c)return;var h=Math.ceil(c.getBoundingClientRect().height);if(h!==last){last=h;parent.postMessage({wyH:h},'*')}}addEventListener('load',function(){m();var n=0;var t=setInterval(function(){m();if(++n>16)clearInterval(t)},400)});addEventListener('resize',m);if(window.ResizeObserver){var o=new ResizeObserver(m);addEventListener('load',function(){var r=document.querySelector('main');if(r&&r.firstElementChild)o.observe(r.firstElementChild)})}})()</script>`

function pageFor(html: string, id: string, palette: string, mode: PreviewMode) {
  const withLook = html.includes('</head>') ? html.replace('</head>', `<style id="wy-look">${paletteCss(palette, mode)};html{color-scheme:${mode}}</style></head>`) : html
  return sandboxPreviewHtml(withLook, `gallery-${id}`, { relayErrors: false }).replace(/<head[^>]*>/i, m => m + MEASURE)
}

export default function DesignPreview({ id, files, palette = 'paper', mode = 'light', device = 'desktop', fixedHeight, startHeight = 640 }: {
  id: string
  files: Record<string, { content: string; path: string }>
  palette?: string
  mode?: PreviewMode
  /** A named device, or a width in pixels. */
  device?: PreviewDevice | number
  /** Designs that fill the screen are shown in a frame of this height instead of growing to their own height. */
  fixedHeight?: number
  /** The height of the frame until the design has said how tall it is. */
  startHeight?: number
}) {
  const [html, setHtml] = useState<{ id: string; html: string | null; error: string | null }>({ id: '', html: null, error: null })
  const [url, setUrl] = useState<string | null>(null)
  const [settled, setSettled] = useState<{ id: string; h: number } | null>(null)
  const pending = useRef<{ url: string; h: number; n: number; t: ReturnType<typeof setTimeout> | null }>({ url: '', h: 0, n: 0, t: null })
  const [box, setBox] = useState(0)
  const hostRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    let live = true
    buildDesign(id, files).then(h => { if (live) setHtml({ id, html: h, error: null }) })
      .catch(e => { if (live) setHtml({ id, html: null, error: String(e?.message ?? e).slice(0, 200) }) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // One address per look. The frame is reloaded only when the page itself changes, and the old address is released after the new one is shown.
  useEffect(() => {
    if (html.id !== id || !html.html) return
    const u = URL.createObjectURL(new Blob([pageFor(html.html, id, palette, mode)], { type: 'text/html' }))
    setUrl(prev => { if (prev) setTimeout(() => URL.revokeObjectURL(prev), 1500); return u })
    return () => { /* released by the next look */ }
  }, [html, id, palette, mode])

  // The design says how tall it is. It is measured while the frame is screen-shaped (designs that stretch to the screen then stay that shape),
  // and the frame is set to that once the page has settled, and once more if it grew. Nothing keeps resizing it after that.
  useEffect(() => {
    const p = pending.current
    p.url = url ?? ''; p.n = 0; p.h = 0
    if (p.t) { clearTimeout(p.t); p.t = null }
    const on = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow || !url) return
      const h = (e.data as { wyH?: number } | null)?.wyH
      if (typeof h !== 'number' || h <= 0) return
      p.h = h
      if (p.t || p.n >= 2) return
      p.t = setTimeout(() => { p.t = null; p.n++; setSettled(prev => (prev && prev.id === id && p.n > 1 && p.h <= prev.h + 4 ? prev : { id, h: p.h })) }, p.n === 0 ? 1100 : 1600)
    }
    window.addEventListener('message', on)
    return () => { window.removeEventListener('message', on); if (p.t) { clearTimeout(p.t); p.t = null } }
  }, [url, id])

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setBox(el.clientWidth))
    ro.observe(el)
    setBox(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const width = typeof device === 'number' ? device : DEVICE_WIDTH[device]
  const scale = box > 0 ? Math.min(1, box / width) : 1
  const own = settled && settled.id === id ? settled.h : 0
  const height = fixedHeight ?? (own ? Math.min(1600, Math.max(160, own)) : startHeight)
  const shown = html.id === id && !!url

  return (
    <div ref={hostRef} style={{ width: '100%' }}>
      <div style={{ width: width * scale, height: height * scale, margin: '0 auto', position: 'relative', transition: 'height .2s ease' }}>
        {shown && url ? (
          <iframe ref={frameRef} title="Design preview" src={url} sandbox={EDITOR_PREVIEW_SANDBOX}
            style={{ width, height, border: 0, background: 'transparent', transform: `scale(${scale})`, transformOrigin: '0 0', display: 'block', position: 'absolute', inset: 0 }} />
        ) : (
          <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', color: html.id === id && html.error ? 'var(--app-bad)' : 'var(--app-text-3)', fontSize: 13 }}>
            {html.id === id && html.error ? `This design could not be shown: ${html.error}` : <span className="wy-skeleton" style={{ width: '70%', height: '55%', borderRadius: 12 }} />}
          </div>
        )}
      </div>
    </div>
  )
}
