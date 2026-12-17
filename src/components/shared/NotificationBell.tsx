'use client'
// The bell: everything the platform wants the owner to know, as it happens: a payment, a crash, an enquiry, a build, a project going live.
// One list for every kind, written once in lib/notifications/catalog. Press one to open the place it is about. Choose what rings the bell
// with the cog. In the dashboard and in both editors.
import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { CATEGORIES, describeNotice, foldRepeats, timeAgo, unreadCount, type Icon, type Tone } from '@/lib/notifications/catalog'

interface Notification { id: string; type: string; payload: Record<string, unknown> | null; read: boolean; created_at: string }

const TONE: Record<Tone, string> = { good: 'var(--app-ok)', warn: 'var(--app-warn)', bad: 'var(--app-bad)', info: 'var(--app-violet)' }
const GLYPH: Record<Icon, string> = { money: '₹', bug: '!', chat: '…', rocket: '↑', build: '✓', bolt: '⚡', mail: '✉', bell: '•', gift: '+', chart: '≈' }

export function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const [prefs, setPrefs] = useState<Record<string, boolean>>({})
  const ref = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  // Where the list sits. It is drawn over the whole page, not inside the bar: a bar that clips or scrolls its contents would hide it.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null)
  // What was new when the bell was opened, so it still stands out while it is on screen even though opening counts as seeing it.
  const [fresh, setFresh] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications')
      if (res.ok) setNotifications(((await res.json()) as { notifications?: Notification[] }).notifications ?? [])
    } catch { /* silent */ }
  }, [])

  useEffect(() => {
    void load()
    const id = setInterval(load, 60_000)
    return () => clearInterval(id)
  }, [load])

  useEffect(() => {
    const handler = (e: MouseEvent) => { const t = e.target as Node; if (ref.current?.contains(t) || panel.current?.contains(t)) return; setOpen(false); setSettings(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setSettings(false) } }
    const place = () => { const r = ref.current?.getBoundingClientRect(); if (r) setAt({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) }) }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', place)
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', key); window.removeEventListener('resize', place) }
  }, [])

  const markRead = async (id: string) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)))
    await fetch('/api/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {})
  }
  const markAllRead = async () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
    await fetch('/api/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) }).catch(() => {})
  }
  const go = async (n: Notification, href: string | null) => {
    await markRead(n.id)
    if (!href) return
    setOpen(false)
    window.location.assign(href)
  }
  const openSettings = async () => {
    setSettings(s => !s)
    try { const r = await fetch('/api/notifications/preferences'); if (r.ok) setPrefs(((await r.json()) as { prefs?: Record<string, boolean> }).prefs ?? {}) } catch { /* silent */ }
  }
  const setCategory = async (types: string[], on: boolean) => {
    const next = { ...prefs }
    for (const t of types) next[t] = on
    setPrefs(next)
    await fetch('/api/notifications/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefs: next }) }).catch(() => {})
  }

  const unread = unreadCount(notifications)
  const rows = foldRepeats(notifications)

  const toggle = async () => {
    if (open) { setOpen(false); setSettings(false); setFresh(new Set()); return }
    const r = ref.current?.getBoundingClientRect()
    if (r) setAt({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) })
    setOpen(true)
    await load()
    // Opening the bell is seeing what is in it: the number clears, and what was new stays highlighted until it is closed.
    setNotifications(prev => { setFresh(new Set(prev.filter(n => !n.read).map(n => n.id))); return prev })
    void markAllRead()
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => void toggle()}
        style={{ position: 'relative', background: 'none', border: 'none', cursor: 'pointer', padding: 6, color: '#8b95a5', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8 }}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        {unread > 0 && <span style={{ position: 'absolute', top: 0, right: 0, minWidth: 15, height: 15, padding: '0 4px', borderRadius: 8, background: 'var(--app-bad)', color: 'var(--app-on-solid)', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1.5px solid var(--app-surface)', boxSizing: 'border-box' }}>{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && at && createPortal(
        <div ref={panel} role="dialog" aria-label="Notifications" style={{ position: 'fixed', top: at.top, right: at.right, width: 340, maxWidth: 'calc(100vw - 16px)', maxHeight: 'calc(100vh - 80px)', background: 'var(--app-surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', zIndex: 2147483000, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#f0f0f4' }}>{settings ? 'What rings the bell' : 'Notifications'}</span>
            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {!settings && fresh.size > 0 && <button type="button" onClick={() => setFresh(new Set())} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: '#818cf8', fontWeight: 600 }}>Clear highlights</button>}
              <button type="button" onClick={openSettings} aria-label={settings ? 'Back to notifications' : 'Choose what rings the bell'} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: '#818cf8', fontWeight: 600 }}>{settings ? 'Back' : 'Choose'}</button>
            </span>
          </div>

          {settings ? (
            <div style={{ padding: '6px 14px 12px' }}>
              {CATEGORIES.map(c => {
                const on = c.types.every(t => prefs[t] !== false)
                return (
                  <label key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 0', borderBottom: '1px solid rgba(255,255,255,0.04)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={on} onChange={e => void setCategory(c.types, e.target.checked)} style={{ marginTop: 3 }} />
                    <span><span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#f0f0f4' }}>{c.label}</span><span style={{ display: 'block', fontSize: 11, color: 'var(--app-text-2)', lineHeight: 1.5 }}>{c.hint}</span></span>
                  </label>
                )
              })}
              <div style={{ fontSize: 11, color: '#6b6b80', marginTop: 8, lineHeight: 1.5 }}>Switching one off stops it here and on your phone. Nothing is lost: you can still see everything in your project.</div>
            </div>
          ) : (
            <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
              {notifications.length === 0 ? (
                <div style={{ padding: '28px 16px', textAlign: 'center', fontSize: 13, color: 'var(--app-text-3)' }}>Nothing yet. Payments, errors, enquiries and new feedback will show up here as they happen.</div>
              ) : rows.map(({ item: n, count, ids }) => {
                const d = describeNotice(n.type, n.payload) ?? { title: 'WyberAi', body: typeof n.payload?.message === 'string' ? n.payload.message : 'You have a new update.', tone: 'info' as Tone, icon: 'bell' as Icon, href: null }
                return (
                  <div key={n.id} role="button" tabIndex={0} onClick={() => void go(n, d.href)} onKeyDown={e => { if (e.key === 'Enter') void go(n, d.href) }}
                    style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.04)', background: ids.some(i => fresh.has(i)) ? 'rgba(99,102,241,0.08)' : 'transparent', cursor: d.href ? 'pointer' : 'default', display: 'flex', gap: 10 }}>
                    <div aria-hidden style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, background: `${TONE[d.tone]}1f`, border: `1px solid ${TONE[d.tone]}40`, color: TONE[d.tone], display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{GLYPH[d.icon]}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#f0f0f4', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.title}</span>
                        {count > 1 && <span style={{ fontSize: 10, color: '#9a9ab0', fontWeight: 500 }}>×{count}</span>}
                        {ids.some(i => fresh.has(i)) && <span aria-label="new" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--app-violet)', flexShrink: 0 }} />}
                      </div>
                      <div style={{ fontSize: 11, color: '#9a9ab0', lineHeight: 1.5, marginTop: 2 }}>{d.body}</div>
                      <div style={{ fontSize: 10, color: '#6b6b80', marginTop: 4 }}>{timeAgo(new Date(n.created_at))}{d.href ? ' · Open' : ''}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}
