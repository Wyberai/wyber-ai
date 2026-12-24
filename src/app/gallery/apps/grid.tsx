'use client'

import Link from 'next/link'
import { useState } from 'react'

type Card = { slug: string; name: string; tagline: string; kind: string; shots?: string[] }
const KINDS = [['', 'All'], ['saas', 'SaaS'], ['webapp', 'Web apps'], ['mobile', 'Mobile'], ['website', 'Websites']]

// The still picture is shown until the pointer is on the card; then the app
// itself runs inside it, so only the cards being looked at cost anything.
function Preview({ app }: { app: Card }) {
  const [live, setLive] = useState(false)
  const phone = app.kind === 'mobile'
  // A full app has a server, so its card shows real screens instead of running here.
  if (app.shots) {
    return (
      <div onMouseEnter={() => setLive(true)} onMouseLeave={() => setLive(false)} style={{ position: 'relative', aspectRatio: '16/10', overflow: 'hidden', borderRadius: 12, background: '#1a1f27' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/app-previews/full/${app.shots[live ? 1 : 0] ?? app.shots[0]}`} alt={`${app.name} screen`} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />
        <span style={{ position: 'absolute', right: 8, bottom: 8, padding: '3px 10px', borderRadius: 99, background: '#eef2f7', color: '#0c0f14', fontSize: 12, fontWeight: 700 }}>Full app</span>
      </div>
    )
  }
  return (
    <div onMouseEnter={() => setLive(true)} onMouseLeave={() => setLive(false)} style={{ position: 'relative', aspectRatio: '16/10', overflow: 'hidden', borderRadius: 12, background: '#1a1f27' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/app-previews/shots/${app.slug}.jpg`} alt={`${app.name} screen`} loading="lazy" style={{ width: '100%', height: '100%', objectFit: phone ? 'contain' : 'cover', objectPosition: 'top' }} />
      {live && (
        <iframe title={`${app.name} live preview`} src={`/app-previews/${app.slug}.html`} sandbox="allow-scripts" tabIndex={-1}
          style={{ position: 'absolute', top: 0, left: phone ? '50%' : 0, width: phone ? 390 : '400%', height: phone ? 800 : '400%', transform: phone ? 'translateX(-50%) scale(.42)' : 'scale(.25)', transformOrigin: phone ? 'top center' : '0 0', border: 0, pointerEvents: 'none' }} />
      )}
    </div>
  )
}

export default function Grid({ apps }: { apps: Card[] }) {
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(24)
  const list = apps.filter((a) => (!kind || a.kind === kind) && `${a.name} ${a.tagline}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <main style={{ minHeight: '100vh', background: '#0c0f14', color: '#eef2f7', padding: '40px clamp(16px,4vw,56px)' }}>
      <Link href="/" style={{ display: 'inline-block', marginBottom: 14, color: '#9aa8bb', textDecoration: 'none' }}>&larr; WyberAi</Link>
      <h1 style={{ fontSize: 'clamp(30px,4vw,48px)', margin: 0 }}>Ready-made apps</h1>
      <p style={{ color: '#9aa8bb', maxWidth: 560 }}>{apps.length} apps. Point at one to see more, open it, then use it or build on it. {apps.filter((a) => a.shots).length} are full apps with their own server and database.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '22px 0' }}>
        {KINDS.map(([id, label]) => (
          <button key={id} onClick={() => { setKind(id); setLimit(24) }} aria-pressed={kind === id}
            style={{ padding: '8px 16px', borderRadius: 99, border: '1px solid #2b3442', background: kind === id ? '#eef2f7' : 'transparent', color: kind === id ? '#0c0f14' : '#eef2f7', cursor: 'pointer' }}>
            {label} {apps.filter((a) => !id || a.kind === id).length}
          </button>
        ))}
        <input aria-label="Search apps" placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(24) }} style={{ padding: '8px 14px', borderRadius: 99, border: '1px solid #2b3442', background: '#141922', color: '#eef2f7', minWidth: 220 }} />
      </div>
      <div style={{ display: 'grid', gap: 22, gridTemplateColumns: 'repeat(auto-fill,minmax(290px,1fr))' }}>
        {list.slice(0, limit).map((a) => (
          <Link key={a.slug} href={`/gallery/apps/${a.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <Preview app={a} />
            <h2 style={{ fontSize: 17, margin: '10px 0 2px' }}>{a.name}</h2>
            <p style={{ color: '#9aa8bb', margin: 0, fontSize: 14 }}>{a.tagline}</p>
          </Link>
        ))}
      </div>
      {!list.length && <p style={{ color: '#9aa8bb' }}>No app matches that.</p>}
      {list.length > limit && <button onClick={() => setLimit(limit + 24)} style={{ display: 'block', margin: '32px auto', padding: '10px 22px', borderRadius: 99, border: '1px solid #2b3442', background: 'transparent', color: '#eef2f7', cursor: 'pointer' }}>Show more</button>}
    </main>
  )
}
