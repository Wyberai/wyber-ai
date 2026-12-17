'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/gallery-thumb'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { BROWSE_NOTE, GALLERY, GALLERY_CATEGORIES, PREVIEW_PALETTES, defaultDevice, defaultLook, previewFilesFor, requestFor, type GalleryCategory, type PreviewMode } from '@/lib/component-gallery'
import { blockPrice } from '@/lib/block-price'
import { buildDesign, type PreviewDevice } from '@/components/gallery/DesignPreview'

// The same in-browser preview the editor uses, so what is shown here is what a built site renders.
const DesignPreview = dynamic(() => import('@/components/gallery/DesignPreview'), { ssr: false })

// Designs that fill the screen (video, scroll stories) cannot grow to a height of their own, so they get a screen-shaped frame.
const SCREEN_FILLING = new Set<string>(['Video and motion heroes', 'Scroll stories', 'Media', 'Product showcase'])

const ACCENT = '#0EA5E9'
const INK = '#eeeef4'
const INK2 = '#9aa3b5'
const LINE = 'rgba(255,255,255,0.08)'
const PANEL = '#0f141d'

const DEVICES: { id: PreviewDevice; label: string; hint: string }[] = [
  { id: 'phone', label: 'Phone', hint: '390 px wide' },
  { id: 'tablet', label: 'Tablet', hint: '820 px wide' },
  { id: 'desktop', label: 'Computer', hint: '1280 px wide' },
]

const segment = (on: boolean): React.CSSProperties => ({
  padding: '6px 12px', fontSize: 12.5, fontWeight: 600, border: 'none', cursor: 'pointer', borderRadius: 7,
  background: on ? 'rgba(14,165,233,0.16)' : 'transparent', color: on ? '#7dd3fc' : INK2, transition: 'background .15s, color .15s',
})
const group: React.CSSProperties = { display: 'inline-flex', gap: 2, padding: 3, borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}` }
const action = (primary: boolean): React.CSSProperties => ({
  padding: '9px 14px', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer',
  border: primary ? '1px solid rgba(14,165,233,0.45)' : `1px solid ${LINE}`,
  background: primary ? 'rgba(14,165,233,0.14)' : 'transparent', color: primary ? '#7dd3fc' : '#c8d3e0',
})

export default function ComponentsClient() {
  const [category, setCategory] = useState<GalleryCategory | 'All'>('All')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('HeroEditorial')
  const [copied, setCopied] = useState('')
  const [device, setDevice] = useState<PreviewDevice>('desktop')
  const [mode, setMode] = useState<PreviewMode | null>(null)
  const [palette, setPalette] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return GALLERY
      .filter(o => (category === 'All' || o.category === category) && (!q || `${o.label} ${o.blurb} ${o.category}`.toLowerCase().includes(q)))
      .sort((a, b) => GALLERY_CATEGORIES.indexOf(a.category) - GALLERY_CATEGORIES.indexOf(b.category))
  }, [category, query])
  const selected = GALLERY.find(o => o.id === selectedId) ?? GALLERY[0]
  const files = useMemo(() => previewFilesFor(selected), [selected])
  const base = defaultLook(selected)
  const lookMode = mode ?? base.mode
  const lookPalette = palette ?? base.palette

  // A design can be linked to: /components#HeroEditorial
  useEffect(() => {
    const fromHash = decodeURIComponent(window.location.hash.slice(1))
    if (fromHash && GALLERY.some(o => o.id === fromHash)) setSelectedId(fromHash)
  }, [])
  const pick = useCallback((id: string) => {
    setSelectedId(id)
    setMode(null)
    setPalette(null)
    const o = GALLERY.find(x => x.id === id)
    if (o && defaultDevice(o) === 'phone') setDevice('phone')
    history.replaceState(null, '', `#${id}`)
  }, [])

  // Warm the designs next to the one being looked at, so moving down the list does not wait.
  useEffect(() => {
    const i = shown.findIndex(o => o.id === selected.id)
    const t = setTimeout(() => { for (const o of [shown[i + 1], shown[i + 2], shown[i - 1]]) if (o) void buildDesign(o.id, previewFilesFor(o)).catch(() => {}) }, 700)
    return () => clearTimeout(t)
  }, [shown, selected.id])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const i = shown.findIndex(o => o.id === selected.id)
    const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (next) { e.preventDefault(); pick(next.id); listRef.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.scrollIntoView({ block: 'nearest' }) }
  }

  const copy = async (what: 'code' | 'request') => {
    const text = what === 'code' ? selected.usage : requestFor(selected)
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 2000) } catch { setCopied('') }
  }

  const fixed = SCREEN_FILLING.has(selected.category) ? (device === 'phone' ? 720 : device === 'tablet' ? 640 : 680) : undefined
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const o of GALLERY) m.set(o.category, (m.get(o.category) ?? 0) + 1); return m }, [])
  const stageBg = lookMode === 'dark' ? '#080b11' : '#e9ecf2'

  return (
    <div style={{ minHeight: '100vh', background: '#070b12', color: INK, padding: '18px 20px 72px' }}>
      <div style={{ maxWidth: 1440, margin: '0 auto' }}>
        <Link href="/" style={{ color: INK2, fontSize: 13, textDecoration: 'none' }}>← WyberAi</Link>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap', margin: '8px 0 4px' }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>Design options</h1>
          <span style={{ color: INK2, fontSize: 14 }}>{GALLERY.length} designs, each running live</span>
        </div>
        <p style={{ color: INK2, maxWidth: 980, lineHeight: 1.55, margin: 0, fontSize: 13 }}>
          See each one on a phone, a tablet and a computer, in light and in dark. Phone apps have their own set in the editor. {BROWSE_NOTE}
        </p>

        <div style={{ display: 'flex', gap: 8, margin: '14px 0 14px', alignItems: 'center', flexWrap: 'wrap' }}>
          <select aria-label="Kind of design" value={category} onChange={e => { const c = e.target.value as GalleryCategory | 'All'; setCategory(c); const first = c === 'All' ? null : GALLERY.find(o => o.category === c); if (first) pick(first.id) }}
            style={{ padding: '9px 12px', borderRadius: 9, border: `1px solid ${LINE}`, background: PANEL, color: INK, fontSize: 13.5, minWidth: 240 }}>
            <option value="All">All kinds ({GALLERY.length})</option>
            {GALLERY_CATEGORIES.map(c => <option key={c} value={c}>{c} ({counts.get(c) ?? 0})</option>)}
          </select>
          <input aria-label="Search designs" placeholder="Search by name or idea" value={query} onChange={e => setQuery(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 9, border: `1px solid ${LINE}`, background: PANEL, color: INK, fontSize: 13.5, minWidth: 220, flex: '0 1 320px' }} />
          <span style={{ color: INK2, fontSize: 12.5 }}>{shown.length} shown. Use the up and down keys to move through them.</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(250px, 320px) minmax(0, 1fr)', gap: 20, alignItems: 'start' }} className="gallery-grid">
          <div ref={listRef} onKeyDown={onKey} style={{ background: PANEL, border: `1px solid ${LINE}`, borderRadius: 14, padding: 8, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', position: 'sticky', top: 16 }} role="listbox" aria-label="Designs" className="gallery-list">
            {shown.length === 0 ? <p style={{ color: INK2, padding: 12, fontSize: 13 }}>Nothing matches. Try another word.</p> : null}
            {shown.map((o, i) => {
              const on = o.id === selected.id
              const newGroup = i === 0 || shown[i - 1].category !== o.category
              return (
                <div key={o.id}>
                  {newGroup && category === 'All' ? <div style={{ padding: '12px 10px 6px', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#6b7488' }}>{o.category}</div> : null}
                  <button type="button" role="option" data-id={o.id} aria-selected={on} onClick={() => pick(o.id)}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: 8, borderRadius: 10, border: on ? '1px solid rgba(14,165,233,0.5)' : '1px solid transparent', cursor: 'pointer', background: on ? 'rgba(14,165,233,0.1)' : 'transparent', color: INK }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(o.id)} alt="" loading="lazy" width={288} height={180} onError={e => { e.currentTarget.style.visibility = 'hidden' }}
                      style={{ display: 'block', width: '100%', aspectRatio: '16 / 10', objectFit: 'cover', borderRadius: 7, marginBottom: 8, background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}` }} />
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{o.label}</div>
                  </button>
                </div>
              )
            })}
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ background: PANEL, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden' }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '10px 12px', borderBottom: `1px solid ${LINE}` }}>
                <div style={group} role="group" aria-label="Screen size">
                  {DEVICES.map(d => <button key={d.id} type="button" title={d.hint} aria-pressed={device === d.id} style={segment(device === d.id)} onClick={() => setDevice(d.id)}>{d.label}</button>)}
                </div>
                <div style={group} role="group" aria-label="Light or dark">
                  {(['light', 'dark'] as const).map(m => <button key={m} type="button" aria-pressed={lookMode === m} style={segment(lookMode === m)} onClick={() => setMode(m)}>{m === 'light' ? 'Light' : 'Dark'}</button>)}
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} role="group" aria-label="Colours">
                  {PREVIEW_PALETTES.map(p => (
                    <button key={p.id} type="button" aria-label={p.label} aria-pressed={lookPalette === p.id} title={p.label} onClick={() => setPalette(p.id)}
                      style={{ width: 22, height: 22, borderRadius: 999, background: p.swatch, border: lookPalette === p.id ? '2px solid #fff' : '2px solid transparent', outline: lookPalette === p.id ? `1px solid ${p.swatch}` : 'none', outlineOffset: 1, cursor: 'pointer' }} />
                  ))}
                </div>
                <span style={{ marginLeft: 'auto', fontSize: 12, color: INK2 }}>{selected.category}</span>
              </div>

              <div style={{ background: stageBg, backgroundImage: `radial-gradient(${lookMode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(12,14,26,0.08)'} 1px, transparent 1px)`, backgroundSize: '18px 18px', padding: device === 'desktop' ? 20 : 28, transition: 'background-color .2s' }} className="gallery-stage">
                <div style={{ margin: '0 auto', width: 'fit-content', maxWidth: '100%', borderRadius: device === 'phone' ? 34 : 12, padding: device === 'phone' ? 10 : 0, background: device === 'phone' ? '#06080c' : 'transparent', border: device === 'phone' ? '1px solid #2a2f3a' : 'none', boxShadow: '0 1px 2px rgba(0,0,0,.2), 0 18px 50px -12px rgba(0,0,0,.45)' }}>
                  {device !== 'phone' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 12px', background: lookMode === 'dark' ? '#161b25' : '#f4f5f8', borderRadius: '12px 12px 0 0', borderBottom: `1px solid ${lookMode === 'dark' ? '#242a36' : '#dfe2ea'}` }}>
                      {[0, 1, 2].map(i => <span key={i} style={{ width: 9, height: 9, borderRadius: 999, background: lookMode === 'dark' ? '#2e3542' : '#d3d7e0' }} />)}
                      <span style={{ marginLeft: 10, fontSize: 11.5, color: lookMode === 'dark' ? '#7b8498' : '#8a91a3' }}>yoursite.com</span>
                    </div>
                  )}
                  <div style={{ borderRadius: device === 'phone' ? 26 : '0 0 12px 12px', overflow: 'hidden', background: '#fff' }}>
                    <DesignPreview id={selected.id} files={files} palette={lookPalette} mode={lookMode} device={device} fixedHeight={fixed} startHeight={device === 'phone' ? 720 : device === 'tablet' ? 800 : 720} />
                  </div>
                </div>
              </div>
            </div>

            <div style={{ background: PANEL, border: `1px solid ${LINE}`, borderRadius: 14, padding: 18, marginTop: 14 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{selected.label}</h2>
                <span style={{ fontSize: 12.5, color: INK2 }}>{selected.category} · {blockPrice(selected.category, selected.id)} credits to apply</span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" style={action(true)} onClick={() => copy('request')}>{copied === 'request' ? 'Copied' : 'Copy my request for the editor'}</button>
                  <button type="button" style={action(false)} onClick={() => copy('code')}>{copied === 'code' ? 'Copied' : 'Copy the code'}</button>
                </span>
              </div>
              <p style={{ color: INK2, fontSize: 13.5, lineHeight: 1.6, margin: '10px 0 0', maxWidth: 760 }}>{selected.blurb} The text shown is made up. In your project it uses your own words and pictures.</p>
              <details style={{ marginTop: 12 }}>
                <summary style={{ cursor: 'pointer', fontSize: 13, color: INK2 }}>Show the code</summary>
                <pre style={{ background: 'rgba(0,0,0,0.3)', padding: 12, borderRadius: 8, overflowX: 'auto', fontSize: 12, color: '#c8d3e0', whiteSpace: 'pre-wrap', marginTop: 8 }}>{selected.usage}</pre>
              </details>
            </div>
          </div>
        </div>
        <style>{`
          @media (max-width: 900px) { .gallery-grid { grid-template-columns: 1fr !important; } .gallery-list { position: static !important; max-height: 340px !important; } }
          .wy-skeleton { display: block; background: linear-gradient(100deg, rgba(128,138,160,.12) 30%, rgba(128,138,160,.24) 50%, rgba(128,138,160,.12) 70%); background-size: 200% 100%; animation: wy-sk 1.3s linear infinite; }
          @keyframes wy-sk { from { background-position: 200% 0 } to { background-position: -200% 0 } }
          @media (prefers-reduced-motion: reduce) { .wy-skeleton { animation: none } }
          .gallery-stage button:focus-visible, .gallery-list button:focus-visible { outline: 2px solid ${ACCENT}; outline-offset: 2px }
        `}</style>
      </div>
    </div>
  )
}
