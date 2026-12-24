'use client'

import Link from 'next/link'
import { useState } from 'react'

type Props = { app: { slug: string; name: string; tagline: string; kind: string; label: string }; features: string[]; price: number; full?: { shots: { file: string; label: string }[]; missing: string } }

export default function Detail({ app, features, price, full }: Props) {
  const [shot, setShot] = useState(0)
  const [phone, setPhone] = useState(app.kind === 'mobile')
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')

  async function go(action: 'use' | 'build') {
    setBusy(action)
    setNote('')
    try {
      const res = await fetch('/api/app-store/unlock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: app.slug, action }) })
      const body = await res.json().catch(() => ({}))
      if (res.status === 401) window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`
      else if (res.status === 402) setNote(`You need ${price} credits for this. Top up on the pricing page, then try again.`)
      else if (!res.ok) setNote(body.error || 'Something went wrong')
      else if (action === 'build') window.location.href = `/project/${body.projectId}`
      else {
        setNote(body.charged ? `${body.charged} credits used. Your download is starting.` : 'You already own this. Your download is starting.')
        window.location.href = `/api/app-store/download?slug=${app.slug}`
      }
    } catch {
      setNote('Could not reach the server. Try again.')
    } finally {
      setBusy('')
    }
  }

  const button = (primary: boolean) => ({ padding: '12px 20px', borderRadius: 10, border: '1px solid #2b3442', background: primary ? '#eef2f7' : 'transparent', color: primary ? '#0c0f14' : '#eef2f7', fontWeight: 600, cursor: 'pointer', width: '100%' })

  return (
    <main style={{ minHeight: '100vh', background: '#0c0f14', color: '#eef2f7', padding: '24px clamp(16px,3vw,40px)' }}>
      <Link href="/gallery/apps" style={{ color: '#9aa8bb' }}>← All apps</Link>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, marginTop: 18, alignItems: 'flex-start' }}>
        <section style={{ flex: '1 1 280px', maxWidth: 360 }}>
          <span style={{ color: '#9aa8bb', fontSize: 13 }}>{app.label}</span>
          <h1 style={{ margin: '4px 0 6px', fontSize: 36 }}>{app.name}</h1>
          <p style={{ color: '#9aa8bb', marginTop: 0 }}>{app.tagline}</p>
          <ul style={{ paddingLeft: 18, lineHeight: 1.9, listStyle: 'disc', margin: '14px 0 18px' }}>{features.map((f) => <li key={f}>{f}</li>)}</ul>
          <div style={{ display: 'grid', gap: 10 }}>
            <button style={button(true)} disabled={!!busy} onClick={() => go('build')}>{busy === 'build' ? 'Opening…' : `${full ? 'Build on the screen-only starter' : 'Build on this'} · ${price} credits`}</button>
            <button style={button(false)} disabled={!!busy} onClick={() => go('use')}>{busy === 'use' ? 'Preparing…' : `Use this · ${price} credits`}</button>
          </div>
          <p role="status" style={{ minHeight: 22, color: '#ffd37a' }}>{note}</p>
          {full ? (
            <p style={{ color: '#7b8798', fontSize: 13 }}>Use this downloads the full app shown here, with its server, database and source. Build on this opens a simpler front-end version in the editor, without the server. Each button is charged once per app. Not included: {full.missing}</p>
          ) : (
            <p style={{ color: '#7b8798', fontSize: 13 }}>Charged once per app for each button. The preview uses sample data; payments, email and messaging are not connected.</p>
          )}
        </section>
        <section style={{ flex: '3 1 520px', minWidth: 0 }}>
          {full ? (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                {full.shots.map((s, i) => <button key={s.file} aria-pressed={shot === i} onClick={() => setShot(i)} style={{ ...button(shot === i), width: 'auto', padding: '6px 14px' }}>{s.label}</button>)}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/app-previews/full/${full.shots[shot].file}`} alt={`${app.name}: ${full.shots[shot].label}`} width={1280} height={800} style={{ display: 'block', width: '100%', height: 'auto', border: '1px solid #2b3442', borderRadius: 12 }} />
              <p style={{ color: '#7b8798', fontSize: 13 }}>Screens of the app itself, filled with sample data.</p>
            </>
          ) : (<>
          {app.kind !== 'mobile' && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              {[[false, 'Desktop'], [true, 'Phone']].map(([v, label]) => <button key={String(label)} aria-pressed={phone === v} onClick={() => setPhone(v as boolean)} style={{ ...button(phone === v), width: 'auto', padding: '6px 14px' }}>{label as string}</button>)}
            </div>
          )}
          <iframe title={`${app.name} preview`} src={`/app-previews/${app.slug}.html`} sandbox="allow-scripts" style={{ display: 'block', width: phone ? 390 : '100%', maxWidth: '100%', height: '80vh', margin: '0 auto', border: '1px solid #2b3442', borderRadius: phone ? 34 : 12, background: '#fff' }} />
          </>)}
        </section>
      </div>
    </main>
  )
}
