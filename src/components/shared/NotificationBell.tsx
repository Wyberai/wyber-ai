'use client'
// The bell: everything the platform wants the owner to know, as it happens: a payment, a crash, an enquiry, a build, a project going live.
// One list for every kind, written once in lib/notifications/catalog. Press one to open the place it is about. Choose what rings the bell
// with the cog. In the dashboard and in both editors.
import { useState, useEffect, useRef, useCallback } from 'react'
import { CATEGORIES, describeNotice, timeAgo, type Icon, type Tone } from '@/lib/notifications/catalog'

interface Notification { id: string; type: string; payload: Record<string, unknown> | null; read: boolean; created_at: string }

const TONE: Record<Tone, string> = { good: '#22c55e', warn: '#f59e0b', bad: '#ef4444', info: '#6366f1' }
const GLYPH: Record<Icon, string> = { money: '₹', bug: '!', chat: '…', rocket: '↑', build: '✓', bolt: '⚡', mail: '✉', bell: '•', gift: '+', chart: '≈' }

export function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const [prefs, setPrefs] = useState<Record<string, boolean>>({})
  const ref = useRef<HTMLDivElement>(null)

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
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setSettings(false) } }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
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

  const unread = notifications.filter(n => !n.read).length

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => { setOpen(v => !v); if (!open) void load() }}
        style={{ position: 'relative', background: 'none', border: 'none', cursor: 'pointer', padding: 6, color: '#8b95a5', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8 }}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        {unread > 0 && <span style={{ position: 'absolute', top: 0, right: 0, minWidth: 15, height: 15, padding: '0 4px', borderRadius: 8, background: '#ef4444', color: '#fff', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1.5px solid #0d0d0f', boxSizing: 'border-box' }}>{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, width: 340, maxWidth: 'calc(100vw - 24px)', background: '#111118', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', zIndex: 1000, overflow: 'hidden' }}>
          <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#f0f0f4' }}>{settings ? 'What rings the bell' : 'Notifications'}</span>
            <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {!settings && unread > 0 && <button type="button" onClick={markAllRead} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: '#818cf8', fontWeight: 600 }}>Mark all read</button>}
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
                    <span><span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#f0f0f4' }}>{c.label}</span><span style={{ display: 'block', fontSize: 11, color: '#8888a0', lineHeight: 1.5 }}>{c.hint}</span></span>
                  </label>
                )
              })}
              <div style={{ fontSize: 11, color: '#6b6b80', marginTop: 8, lineHeight: 1.5 }}>Switching one off stops it here and on your phone. Nothing is lost: you can still see everything in your project.</div>
            </div>
          ) : (
            <div style={{ maxHeight: 380, overflowY: 'auto' }}>
              {notifications.length === 0 ? (
                <div style={{ padding: '28px 16px', textAlign: 'center', fontSize: 13, color: '#71717a' }}>Nothing yet. Payments, errors, enquiries and new feedback will show up here as they happen.</div>
              ) : notifications.map(n => {
                const d = describeNotice(n.type, n.payload) ?? { title: 'WyberAi', body: typeof n.payload?.message === 'string' ? n.payload.message : 'You have a new update.', tone: 'info' as Tone, icon: 'bell' as Icon, href: null }
                return (
                  <div key={n.id} role="button" tabIndex={0} onClick={() => void go(n, d.href)} onKeyDown={e => { if (e.key === 'Enter') void go(n, d.href) }}
                    style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.04)', background: n.read ? 'transparent' : 'rgba(99,102,241,0.06)', cursor: d.href ? 'pointer' : 'default', display: 'flex', gap: 10 }}>
                    <div aria-hidden style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, background: `${TONE[d.tone]}1f`, border: `1px solid ${TONE[d.tone]}40`, color: TONE[d.tone], display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{GLYPH[d.icon]}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#f0f0f4', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.title}</span>
                        {!n.read && <span aria-label="unread" style={{ width: 6, height: 6, borderRadius: '50%', background: '#6366f1', flexShrink: 0 }} />}
                      </div>
                      <div style={{ fontSize: 11, color: '#9a9ab0', lineHeight: 1.5, marginTop: 2 }}>{d.body}</div>
                      <div style={{ fontSize: 10, color: '#6b6b80', marginTop: 4 }}>{timeAgo(new Date(n.created_at))}{d.href ? ' · Open' : ''}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
