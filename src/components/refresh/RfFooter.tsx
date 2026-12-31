import { DUBAI_OFFICE, US_OFFICE } from '@/lib/company'
import Link from 'next/link'
import { COLS } from '@/components/signal/SignalFooter'
import { localePath } from '@/lib/i18n/hreflang'
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n/locales'

import { ArrowChip } from './Arrow'
import { CTA } from '@/content/refresh/home'

/**
 * The shared footer of the refreshed site: a closing call to action and the link columns. Used by /refresh and, through the
 * shared Footer, by every marketing page. Needs `.rf` tokens above it (src/styles/refresh.css).
 */
export function RfFooter({ locale = DEFAULT_LOCALE, cta = true }: { locale?: Locale; cta?: boolean }) {
  return (
    <footer className="rf-foot">
      <div className="rf-wrap">
        {cta && <div className="rf-cta"><h2>{CTA.h}</h2><Link className="rf-btn" href="/signup">{CTA.btn} <ArrowChip /></Link><p className="rf-fine" style={{ marginTop: 18 }}>{CTA.fine}</p></div>}
        <div className="rf-cols">
          <div><p>Turn plain English into full-stack apps. Build, preview, and deploy before lunch.</p><p style={{ marginTop: 12 }}>A product by SignalPulse Technologies. {US_OFFICE.line}. hello@wyberai.com</p><p style={{ marginTop: 12 }}>Dubai office: {DUBAI_OFFICE.company}, {DUBAI_OFFICE.line}</p></div>
          {COLS.map(c => <div key={c.heading}><h4>{c.heading}</h4>{c.links.map(([l, h]) => <Link key={h} href={localePath(h, locale)}>{l}</Link>)}</div>)}
        </div>
        <div className="rf-base"><span>© {new Date().getFullYear()} SignalPulse Technologies LLC. All rights reserved.</span><span><Link href="/privacy" style={{ display: 'inline' }}>Privacy</Link> · <Link href="/terms" style={{ display: 'inline' }}>Terms</Link> · <Link href="/cookies" style={{ display: 'inline' }}>Cookies</Link></span></div>
      </div>
    </footer>
  )
}
