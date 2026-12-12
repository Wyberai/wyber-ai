'use client'
import { useEffect, useRef, useState } from 'react'

// The site's own assistant, for visitors. Shown only when the platform and the owner both turned it on (the page asks /concierge.json, and
// nothing is drawn on a 404). It lives on the wyberai.com page that frames the app, not inside the app.
// What it shows a visitor is deliberately plain: it is an AI, it can be wrong, it cannot confirm a booking, and nothing is passed on to the
// business until the visitor presses Send on a summary of exactly what would go.

interface Msg { role: 'user' | 'assistant'; content: string }
interface Pending { token: string; title: string; summary: { label: string; value: string }[] }
interface Config { projectId: string; name: string; greeting: string }

const ACCENT = '#0EA5E9'
const MAX_CHARS = 500

export default function SiteConcierge({ slug }: { slug: string }) {
  const [cfg, setCfg] = useState<Config | null>(null)
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [note, setNote] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    const ask = () => fetch(`/app/${encodeURIComponent(slug)}/concierge.json`).then(r => (r.ok ? r.json() : null)).then(j => { if (live && j?.projectId) setCfg(j) }).catch(() => {})
    // After the page has settled, so it never competes with the app that was asked for.
    const w = window as unknown as { requestIdleCallback?: (f: () => void) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(ask); else setTimeout(ask, 1500)
    return () => { live = false }
  }, [slug])

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }) }, [msgs, pending, busy, note, open])
  useEffect(() => { if (open) inputRef.current?.focus() }, [open])

  if (!cfg) return null
  const endpoint = `/api/site-concierge/${cfg.projectId}`
  const intro = cfg.greeting || `Hi! I'm the assistant for ${cfg.name}. Ask me about services, prices or opening hours, or leave a message for the business.`

  const post = async (body: unknown) => {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: res.status, json: await res.json().catch(() => ({})) as Record<string, unknown> }
  }

  const send = async () => {
    const t = text.trim()
    if (!t || busy) return
    const next: Msg[] = [...msgs, { role: 'user', content: t }]
    setMsgs(next); setText(''); setBusy(true); setNote(''); setPending(null)
    try {
      const { json } = await post({ messages: next })
      const reply = typeof json.reply === 'string' && json.reply ? json.reply : 'Sorry, I could not answer that. Please try again.'
      setMsgs([...next, { role: 'assistant', content: reply }])
      const p = json.pending as (Pending & { action: string }) | undefined
      if (p?.token) setPending({ token: p.token, title: p.title, summary: p.summary })
    } catch { setMsgs([...next, { role: 'assistant', content: 'Sorry, I could not connect. Please try again.' }]) }
    setBusy(false)
  }

  const confirm = async () => {
    if (!pending || busy) return
    setBusy(true)
    try {
      const { json } = await post({ confirm: pending.token })
      const result = json.result as { status?: string; message?: string } | undefined
      const ok = result?.status === 'delivered' || result?.status === 'partly_delivered'
      setMsgs(m => [...m, { role: 'assistant', content: result?.message || (ok ? 'Sent.' : 'It could not be sent. Please contact the business directly.') }])
      if (ok || result?.status === 'duplicate' || result?.status === 'invalid') setPending(null)
    } catch { setNote('It could not be sent. Please try again.') }
    setBusy(false)
  }

  const bubble = (m: Msg, i: number) => (
    <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '86%', padding: '8px 12px', borderRadius: m.role === 'user' ? '14px 14px 4px 14px' : '14px 14px 14px 4px', background: m.role === 'user' ? ACCENT : '#f1f3f7', color: m.role === 'user' ? '#04202e' : '#1a1f2b', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.content}</div>
  )

  return (
    <>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Ask ${cfg.name}'s assistant`}
          style={{ position: 'fixed', left: 16, bottom: 52, zIndex: 9999, height: 48, padding: '0 18px', borderRadius: 999, border: 'none', background: ACCENT, color: '#04202e', fontWeight: 700, fontSize: 14, cursor: 'pointer', boxShadow: '0 6px 24px rgba(0,0,0,0.25)', fontFamily: 'inherit' }}>
          Ask us
        </button>
      )}
      {open && (
        <section role="dialog" aria-label={`${cfg.name} assistant`}
          style={{ position: 'fixed', left: 16, bottom: 52, zIndex: 9999, width: 'min(360px, calc(100vw - 32px))', height: 'min(540px, calc(100vh - 80px))', display: 'flex', flexDirection: 'column', background: '#fff', color: '#1a1f2b', borderRadius: 16, boxShadow: '0 12px 48px rgba(0,0,0,0.32)', overflow: 'hidden', fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif' }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderBottom: '1px solid #e6e9f0' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cfg.name}</div>
              <div style={{ fontSize: 12, color: '#5b6478' }}>AI assistant</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" style={{ border: 'none', background: 'transparent', fontSize: 22, lineHeight: 1, cursor: 'pointer', color: '#5b6478', padding: 4 }}>×</button>
          </header>

          <div aria-live="polite" style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {bubble({ role: 'assistant', content: intro }, -1)}
            {msgs.map(bubble)}
            {busy && !pending && <div style={{ alignSelf: 'flex-start', color: '#5b6478', fontSize: 13 }}>Typing…</div>}
            {pending && (
              <div style={{ border: '1px solid #cfe9f7', background: '#f4fbff', borderRadius: 12, padding: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{pending.title}</div>
                <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 10px', fontSize: 13 }}>
                  {pending.summary.map(s => (<div key={s.label} style={{ display: 'contents' }}><dt style={{ color: '#5b6478' }}>{s.label}</dt><dd style={{ margin: 0, wordBreak: 'break-word' }}>{s.value}</dd></div>))}
                </dl>
                <div style={{ fontSize: 12, color: '#5b6478', margin: '8px 0' }}>Nothing is sent until you press Send. The business replies later; this is a request, not a booking.</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={confirm} disabled={busy} style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: 'none', background: ACCENT, color: '#04202e', fontWeight: 700, fontSize: 13, cursor: busy ? 'wait' : 'pointer' }}>Send to the business</button>
                  <button type="button" onClick={() => setPending(null)} disabled={busy} style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid #cfd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
                </div>
                {note && <div role="alert" style={{ marginTop: 6, fontSize: 12, color: '#b42318' }}>{note}</div>}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={e => { e.preventDefault(); send() }} style={{ borderTop: '1px solid #e6e9f0', padding: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input ref={inputRef} value={text} onChange={e => setText(e.target.value.slice(0, MAX_CHARS))} placeholder="Type your question" aria-label="Your message" maxLength={MAX_CHARS}
                style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 10, border: '1px solid #cfd5e1', fontSize: 14, outline: 'none', color: '#1a1f2b', background: '#fff' }} />
              <button type="submit" disabled={busy || !text.trim()} style={{ padding: '0 14px', borderRadius: 10, border: 'none', background: ACCENT, color: '#04202e', fontWeight: 700, fontSize: 14, cursor: busy || !text.trim() ? 'not-allowed' : 'pointer', opacity: busy || !text.trim() ? 0.6 : 1 }}>Send</button>
            </div>
            <div style={{ fontSize: 11, color: '#6b7488', marginTop: 6, lineHeight: 1.4 }}>AI assistant: it can make mistakes and cannot confirm bookings or prices. Do not share passwords or card details.</div>
          </form>
        </section>
      )}
    </>
  )
}
