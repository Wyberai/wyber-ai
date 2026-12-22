'use client'
import { useEffect, useState } from 'react'
import { buildCalSrc } from '@/lib/consult-attribution'

/**
 * The booking calendar. It passes the ad's tags (utm_source, utm_campaign, and so on, plus which page the visitor came
 * through) into the booking, so each booked call can be traced to the campaign that produced it. Cal.com records utm_*
 * on the booking itself and sends any metadata[...] value back to us in the booking webhook, where the full payload is
 * already stored. It reads only the address bar and sends nothing anywhere except the booking form the visitor fills in.
 */
export function CalEmbed({ base, title, followTheme = false }: { base: string; title: string; followTheme?: boolean }) {
  // A page that can be light waits for its theme before loading the calendar, so the calendar is not loaded twice.
  const [src, setSrc] = useState(followTheme ? undefined : `${base}?embed=true&theme=dark`)
  useEffect(() => {
    const page = followTheme ? document.querySelector('.rf') : null
    const load = () => {
      const theme = page && page.getAttribute('data-theme') !== 'dark' ? 'light' : 'dark'
      try { setSrc(buildCalSrc(base, window.location.search, window.location.pathname, theme)) } catch { setSrc(`${base}?embed=true&theme=${theme}`) }
    }
    load()
    if (!page) return
    const mo = new MutationObserver(load)
    mo.observe(page, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [base, followTheme])
  return (
    <iframe
      src={src}
      loading={followTheme ? 'eager' : 'lazy'}
      title={title}
      className={followTheme ? 'ua-cal' : undefined}
      style={{ width: '100%', height: followTheme ? undefined : 680, border: 'none', display: 'block', background: 'var(--app-surface)' }}
    />
  )
}
