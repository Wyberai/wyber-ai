'use client'
import { useMemo, useState } from 'react'
import { thumbUrl } from '@/lib/gallery-thumb'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { BROWSE_NOTE, GALLERY, GALLERY_CATEGORIES, previewFilesFor, requestFor, type GalleryCategory } from '@/lib/component-gallery'
import { blockPrice } from '@/lib/block-price'

// The same in-browser preview the editor uses, so what is shown here is what a built site renders.
const DesignPreview = dynamic(() => import('@/components/gallery/DesignPreview'), { ssr: false, loading: () => <div style={{ padding: 24, color: '#8797ab' }}>Loading the preview…</div> })

const ACCENT = '#0EA5E9'
const card: React.CSSProperties = { background: '#0d141e', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 }
const chip = (on: boolean): React.CSSProperties => ({ padding: '6px 12px', borderRadius: 999, border: `1px solid ${on ? ACCENT : 'rgba(255,255,255,0.12)'}`, background: on ? 'rgba(14,165,233,0.14)' : 'transparent', color: on ? ACCENT : '#c8d3e0', fontSize: 13, cursor: 'pointer' })
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(14,165,233,0.4)', background: 'rgba(14,165,233,0.12)', color: ACCENT, fontSize: 13, fontWeight: 600, cursor: 'pointer' }

export default function ComponentsClient() {
  const [category, setCategory] = useState<GalleryCategory | 'All'>('All')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('VideoHero')
  const [copied, setCopied] = useState('')

  const shown = useMemo(() => GALLERY.filter(o => (category === 'All' || o.category === category) && (`${o.label} ${o.blurb}`).toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => GALLERY_CATEGORIES.indexOf(a.category) - GALLERY_CATEGORIES.indexOf(b.category)), [category, query])
  const selected = GALLERY.find(o => o.id === selectedId) ?? GALLERY[0]
  const files = useMemo(() => previewFilesFor(selected), [selected])

  const copy = async (what: 'code' | 'request') => {
    const text = what === 'code' ? selected.usage : requestFor(selected)
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 2000) } catch { setCopied('') }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#070b12', color: '#fafafa', padding: '28px 20px 60px' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto' }}>
        <Link href="/" style={{ color: '#8797ab', fontSize: 13, textDecoration: 'none' }}>← WyberAi</Link>
        <h1 style={{ fontSize: 30, fontWeight: 800, margin: '12px 0 6px', letterSpacing: '-0.02em' }}>Design options</h1>
        <p style={{ color: '#aab6c6', maxWidth: 720, lineHeight: 1.6, margin: 0 }}>
          {GALLERY.length} page designs and building blocks, each running live below. Phone apps have their own set in the editor. {BROWSE_NOTE}
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '22px 0 14px', alignItems: 'center' }}>
          <button type="button" style={chip(category === 'All')} onClick={() => setCategory('All')}>All</button>
          {GALLERY_CATEGORIES.map(c => <button key={c} type="button" style={chip(category === c)} onClick={() => { setCategory(c); const first = GALLERY.find(o => o.category === c); if (first) setSelectedId(first.id) }}>{c}</button>)}
          <input aria-label="Search designs" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)}
            style={{ marginLeft: 'auto', padding: '7px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(0,0,0,0.25)', color: '#fafafa', fontSize: 13, minWidth: 180 }} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) 1fr', gap: 18, alignItems: 'start' }} className="gallery-grid">
          <div style={{ ...card, padding: 8, maxHeight: 640, overflowY: 'auto' }} role="listbox" aria-label="Designs">
            {shown.length === 0 ? <p style={{ color: '#8797ab', padding: 12, fontSize: 13 }}>Nothing matches. Try another word.</p> : null}
            {shown.map(o => (
              <button key={o.id} type="button" role="option" aria-selected={o.id === selected.id} onClick={() => setSelectedId(o.id)}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', background: o.id === selected.id ? 'rgba(14,165,233,0.14)' : 'transparent', color: '#fafafa' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(o.id)} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none' }} style={{ display: 'block', width: '100%', height: 96, objectFit: 'cover', objectPosition: 'top', borderRadius: 6, marginBottom: 8, background: 'rgba(255,255,255,0.04)' }} />
                <div style={{ fontSize: 14, fontWeight: 600 }}>{o.label}</div>
                <div style={{ fontSize: 12, color: '#8797ab', marginTop: 2, lineHeight: 1.45 }}>{o.blurb}</div>
              </button>
            ))}
          </div>

          <div>
            <div style={{ ...card, overflow: 'hidden', height: 560, position: 'relative' }}>
              <DesignPreview id={selected.id} files={files} />
            </div>
            <div style={{ ...card, padding: 16, marginTop: 14 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{selected.label}</div>
                <span style={{ fontSize: 12, color: '#8797ab' }}>{selected.category} · {blockPrice(selected.category, selected.id)} credits to apply</span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" style={btn} onClick={() => copy('request')}>{copied === 'request' ? 'Copied' : 'Copy my request for the editor'}</button>
                  <button type="button" style={{ ...btn, background: 'transparent', color: '#c8d3e0', border: '1px solid rgba(255,255,255,0.14)' }} onClick={() => copy('code')}>{copied === 'code' ? 'Copied' : 'Copy the code'}</button>
                </span>
              </div>
              <p style={{ color: '#aab6c6', fontSize: 13, lineHeight: 1.6, margin: '10px 0 0' }}>{selected.blurb} The text shown is made up. In your project it uses your own words and pictures.</p>
              <details style={{ marginTop: 10 }}>
                <summary style={{ cursor: 'pointer', fontSize: 13, color: '#8797ab' }}>Show the code</summary>
                <pre style={{ background: 'rgba(0,0,0,0.3)', padding: 12, borderRadius: 8, overflowX: 'auto', fontSize: 12, color: '#c8d3e0', whiteSpace: 'pre-wrap' }}>{selected.usage}</pre>
              </details>
            </div>
          </div>
        </div>
        <style>{`@media (max-width: 860px) { .gallery-grid { grid-template-columns: 1fr !important; } }`}</style>
      </div>
    </div>
  )
}
