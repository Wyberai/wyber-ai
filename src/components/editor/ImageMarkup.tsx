'use client'
// Draw on an attached picture (a screenshot, a sketch) to show where a change goes. The marked picture replaces the
// one that will be sent. Nothing leaves the browser here.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { fitWithin, MARKUP_MAX_SIDE } from '@/lib/image-markup'

export function ImageMarkup({ src, onDone }: { src: string; onDone: (dataUrl: string) => void }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [open, setOpen] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<{ x: number; y: number }[][]>([])
  const picture = useRef<HTMLImageElement | null>(null)
  const [drawn, setDrawn] = useState(0)

  const paint = () => {
    const c = canvas.current, img = picture.current, ctx = c?.getContext('2d')
    if (!c || !img || !ctx) return
    ctx.drawImage(img, 0, 0, c.width, c.height)
    ctx.strokeStyle = '#e11d48'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(3, Math.round(c.width / 200))
    for (const line of strokes.current) {
      ctx.beginPath()
      line.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))
      ctx.stroke()
    }
  }

  useEffect(() => {
    if (!open) return
    strokes.current = []; setDrawn(0)
    const img = new Image()
    img.onload = () => {
      const c = canvas.current
      if (!c) return
      const size = fitWithin(img.naturalWidth, img.naturalHeight, MARKUP_MAX_SIDE)
      c.width = size.width; c.height = size.height
      picture.current = img
      paint()
    }
    img.src = src
  }, [open, src])

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget, box = c.getBoundingClientRect()
    return { x: (e.clientX - box.left) * (c.width / box.width), y: (e.clientY - box.top) * (c.height / box.height) }
  }
  const button = { background: 'var(--app-surface)', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text)', cursor: 'pointer', fontSize: 12, padding: '4px 10px' } as const

  if (!open) return <button type="button" style={button} onClick={() => setOpen(true)}>{t('markButton')}</button>
  // Drawn on the page itself: inside the chat panel the editor's bars would sit on top of it.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('markButton')} style={{ position: 'fixed', inset: 0, zIndex: 2147483000, background: 'rgba(0,0,0,0.75)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16 }}>
      <div style={{ color: '#fff', fontSize: 13 }}>{t('markHint')}</div>
      <canvas ref={canvas} style={{ maxWidth: '100%', maxHeight: '75vh', touchAction: 'none', cursor: 'crosshair', background: '#fff', borderRadius: 6 }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); strokes.current.push([at(e)]); setDrawn(strokes.current.length) }}
        onPointerMove={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; strokes.current[strokes.current.length - 1]?.push(at(e)); paint() }} />
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" style={button} disabled={!drawn} onClick={() => { strokes.current.pop(); setDrawn(strokes.current.length); paint() }}>{t('markUndo')}</button>
        <button type="button" style={button} onClick={() => setOpen(false)}>{t('markCancel')}</button>
        <button type="button" style={button} disabled={!drawn} onClick={() => { const c = canvas.current; if (c) onDone(c.toDataURL('image/jpeg', 0.9)); setOpen(false) }}>{t('markDone')}</button>
      </div>
    </div>,
    document.body,
  )
}
