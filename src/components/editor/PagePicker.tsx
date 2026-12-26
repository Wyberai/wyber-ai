'use client'
import { Component, useEffect, useState, type ReactNode } from 'react'

type Page = { label: string; current: boolean }
type Props = { getFrame: () => Window | null | undefined; noun: 'Pages' | 'Screens' }

/** Lists the previewed app's own menu entries and jumps to the one chosen (lib/wyber-preview/pages.ts). */
function Picker({ getFrame, noun }: Props) {
  const [open, setOpen] = useState(false)
  const [pages, setPages] = useState<Page[] | null>(null)

  useEffect(() => {
    if (!open) return
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'wyber-pages' && e.source === getFrame() && Array.isArray(e.data.pages)) setPages(e.data.pages)
    }
    window.addEventListener('message', onMessage)
    getFrame()?.postMessage({ type: 'wyber-list-pages' }, '*')
    const none = setTimeout(() => setPages(p => p ?? []), 1500)
    return () => { window.removeEventListener('message', onMessage); clearTimeout(none) }
  }, [open, getFrame])

  const go = (label: string) => { getFrame()?.postMessage({ type: 'wyber-goto', label }, '*'); setOpen(false) }
  const word = noun.toLowerCase()

  return (
    <div style={{ position: 'relative' }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false) }}
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
      <button type="button" onClick={() => { setPages(null); setOpen(o => !o) }} aria-expanded={open} aria-haspopup="menu" title={`Jump to a ${word.slice(0, -1)} of your app`}
        style={{ background: 'none', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 5, color: 'var(--app-text-2)', cursor: 'pointer', padding: '2px 8px', fontSize: 11, whiteSpace: 'nowrap' }}>
        {noun} ▾
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, zIndex: 50, minWidth: 180, maxHeight: 320, overflowY: 'auto', background: 'var(--app-raised)', border: '1px solid color-mix(in srgb, var(--app-text) 12%, transparent)', borderRadius: 8, padding: 4 }}>
          {pages === null && <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--app-text-3)' }}>Looking…</div>}
          {pages?.length === 0 && <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--app-text-3)', width: 200 }}>No menu found on this {word.slice(0, -1)}.</div>}
          {pages?.map(p => (
            <button type="button" role="menuitem" key={p.label} onClick={() => go(p.label)} aria-current={p.current ? 'page' : undefined}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: p.current ? 'color-mix(in srgb, var(--app-accent) 16%, transparent)' : 'none', border: 'none', borderRadius: 5, color: 'var(--app-text)', cursor: 'pointer', padding: '6px 10px', fontSize: 12 }}>
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** A fault in the picker must never take the preview or the editor with it. */
export class PagePicker extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render(): ReactNode { return this.state.failed ? null : <Picker {...this.props} /> }
}
