'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { BUILD_LINKS, MAIN_LINKS } from '@/components/signal/SignalNav'

const SUB: Record<string, string> = {
  'Web apps': 'Describe it, get a live URL',
  'Mobile apps': 'React Native, preview on your phone',
  Websites: 'Pages, bookings, storefronts',
  SaaS: 'Sign-ups and billing, ready to sell',
}
const THEME_KEY = 'wyber-sg-theme'

/**
 * The bar. The Build menu and the phone drawer are native popovers: the browser handles open, close, Escape, click
 * outside and focus return, and CSS anchor positioning places the menu under its button. Only the theme switch and
 * the signed-in check need script.
 */
export function RfNav({ compact = false, themeToggle = !compact, lateLogo = false, cta }: { compact?: boolean; themeToggle?: boolean; lateLogo?: boolean; cta?: [label: string, href: string] } = {}) {
  const [signedIn, setSignedIn] = useState(false)
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const rf = document.querySelector('.rf'); const follow = !rf?.hasAttribute('data-theme')
    const read = () => setDark((follow ? document.documentElement : rf)?.getAttribute('data-theme') === 'dark')
    read()
    const mo = new MutationObserver(read); if (follow) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    let live = true
    import('@/lib/supabase/client').then(({ createClient }) => createClient().auth.getUser()).then(({ data }) => { if (live) setSignedIn(!!data.user) }).catch(() => {})
    return () => { live = false; mo.disconnect() }
  }, [])
  const [logoIn, setLogoIn] = useState(false)
  useEffect(() => {
    if (!lateLogo) return
    const big = document.querySelector('.rf .op-row')
    if (!big || !('IntersectionObserver' in window)) { setLogoIn(true); return }
    // 64px is the bar itself: the big logo counts as gone once it is behind it
    const io = new IntersectionObserver(([e]) => setLogoIn(!e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' })
    io.observe(big)
    return () => io.disconnect()
  }, [lateLogo])
  const toggle = () => {
    const next = !dark; setDark(next)
    const rf = document.querySelector('.rf')
    if (rf?.hasAttribute('data-theme')) rf.setAttribute('data-theme', next ? 'dark' : 'light'); else document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light')
    try { localStorage.setItem(THEME_KEY, next ? 'dark' : 'light'); localStorage.setItem('wyber-theme', next ? 'dark' : 'light') } catch {}
  }
  return (
    <header className={`${compact ? 'rf-nav is-flow' : 'rf-nav'}${lateLogo ? ' late-logo' : ''}${lateLogo && logoIn ? ' logo-in' : ''}`}>
      <div className="rf-wrap">
        {compact && (
          <Link href="/" className="rf-logo is-sm" aria-label="WyberAi home">
            <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0EA5E9" /><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity=".4" /></svg>
            <b>Wyber<i>Ai</i></b>
          </Link>
        )}
        <div className="rf-spacer" />
        <button type="button" className="rf-buildbtn" popoverTarget="rf-build">Build <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg></button>
        <div id="rf-build" popover="auto" className="rf-menu">
          {BUILD_LINKS.map(([l, h]) => <Link key={h} href={h}><b>{l}</b><span>{SUB[l]}</span></Link>)}
        </div>
        {MAIN_LINKS.map(([l, h]) => <Link key={h} href={h} className="rf-lnk">{l}</Link>)}
        {!signedIn && <Link href="/login" className="rf-lnk rf-signin">Sign in</Link>}
        <Link href={cta ? cta[1] : signedIn ? '/dashboard' : '/signup'} className="rf-btn" style={{ minHeight: 40, padding: '0 18px', marginLeft: 6 }}>{cta ? cta[0] : signedIn ? 'Dashboard' : 'Start free'}</Link>
        {themeToggle && <button type="button" className="rf-ico" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />}</svg>
        </button>}
        <button type="button" className="rf-ico rf-burger" popoverTarget="rf-drawer" aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18M3 12h18M3 17h18" /></svg></button>
      </div>
      <div id="rf-drawer" popover="auto" className="rf-drawer">
        {[...BUILD_LINKS, ...MAIN_LINKS, ['Sign in', '/login'] as [string, string]].map(([l, h]) => <Link key={h} href={h}>{l}</Link>)}
      </div>
    </header>
  )
}
