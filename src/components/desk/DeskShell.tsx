'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { createClient } from '@/lib/supabase/client'
import type { DeskUser } from '@/lib/desk/rules'
import '@/app/desk/desk.css'

const ROLE = { admin: 'Admin', lead: 'Team lead', sdr: 'SDR' } as const

const NAV = [
  { key: 'dialer', href: '/desk/dialer', label: 'Dialer', manager: false },
  { key: 'power', href: '/desk/power', label: 'Power dialer', manager: false },
  { key: 'queue', href: '/desk/queue', label: 'Call queue', manager: false },
  { key: 'leads', href: '/desk', label: 'Leads', manager: false },
  { key: 'followups', href: '/desk/followups', label: 'Follow-ups', manager: false },
  { key: 'sequences', href: '/desk/sequences', label: 'Sequences', manager: false },
  { key: 'pipeline', href: '/desk/pipeline', label: 'Pipeline', manager: false },
  { key: 'training', href: '/desk/training', label: 'Training and targets', manager: false },
  { key: 'research', href: '/desk/research', label: 'Lead research', manager: true },
  { key: 'outbound', href: '/desk/outbound', label: 'Outbound emails', manager: true },
  { key: 'upload', href: '/desk/upload', label: 'Upload leads', manager: true },
  { key: 'reports', href: '/desk/reports', label: 'Reports', manager: true },
  { key: 'team', href: '/desk/team', label: 'Team and assignment', manager: true },
  { key: 'calls', href: '/desk/calls', label: 'Calls and spend', manager: true },
] as const

export function DeskShell({ user, active, eyebrow, title, actions, children }: {
  user: DeskUser; active: 'leads' | 'queue' | 'pipeline' | 'team' | 'upload' | 'reports' | 'outbound' | 'research' | 'dialer' | 'followups' | 'sequences' | 'calls' | 'training' | 'power'; eyebrow: string; title: string; actions?: React.ReactNode; children: React.ReactNode
}) {
  const signOut = async () => { await createClient().auth.signOut(); window.location.href = '/desk/login' }
  return (
    <div className="desk">
      <nav className="desk-nav" aria-label="Sales desk">
        <div className="desk-brand"><WyberLogo theme="auto" markSize={26} /></div>
        <div className="desk-eyebrow">Sales desk</div>
        {NAV.filter(n => (!n.manager || user.role !== 'sdr') && (!('admin' in n) || user.role === 'admin')).map(n => (
          <Link key={n.key} className="desk-nav-row" href={n.href} aria-current={active === n.key ? 'page' : undefined}>{n.key === 'leads' && user.role === 'sdr' ? 'My leads' : n.label}</Link>
        ))}
        <div className="desk-me">
          {user.name} · {ROLE[user.role]}<br />
          <button type="button" className="desk-btn" style={{ marginTop: 8 }} onClick={signOut}>Sign out</button>
        </div>
      </nav>
      <main className="desk-main">
        <div className="desk-head">
          <div><div className="desk-eyebrow">{eyebrow}</div><h1>{title}</h1></div>
          <div className="desk-row">{actions}</div>
        </div>
        {children}
      </main>
    </div>
  )
}

/** The time, only once the page is in the browser: the server does not know the reader's time zone. */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export const showTime = (iso: string | null | undefined, now: Date | null): string => {
  if (!iso || !now) return ''
  const d = new Date(iso)
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === now.toDateString()) return `Today ${time}`
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time}`
}

export async function send<T>(method: string, url: string, body: unknown): Promise<T & { error?: string }> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return await res.json()
  } catch {
    return { error: 'Could not reach the server. Nothing was saved.' } as T & { error?: string }
  }
}
