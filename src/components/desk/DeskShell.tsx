'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { createClient } from '@/lib/supabase/client'
import type { DeskUser } from '@/lib/desk/rules'
import '@/app/desk/desk.css'

const ROLE = { admin: 'Admin', lead: 'Team lead', sdr: 'SDR' } as const

export function DeskShell({ user, active, eyebrow, title, actions, children }: {
  user: DeskUser; active: 'leads' | 'team'; eyebrow: string; title: string; actions?: React.ReactNode; children: React.ReactNode
}) {
  const signOut = async () => { await createClient().auth.signOut(); window.location.href = '/desk/login' }
  return (
    <div className="desk">
      <nav className="desk-nav" aria-label="Sales desk">
        <div className="desk-brand"><WyberLogo theme="auto" markSize={26} /></div>
        <div className="desk-eyebrow">Sales desk</div>
        <Link className="desk-nav-row" href="/desk" aria-current={active === 'leads' ? 'page' : undefined}>{user.role === 'sdr' ? 'My leads' : 'Leads'}</Link>
        {user.role !== 'sdr' && <Link className="desk-nav-row" href="/desk/team" aria-current={active === 'team' ? 'page' : undefined}>Team and assignment</Link>}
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
