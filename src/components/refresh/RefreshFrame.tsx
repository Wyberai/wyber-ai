import '@/styles/refresh.css'
import '@/styles/refresh-kit.css'
import type { ReactNode } from 'react'
import { RfNav } from './RfNav'
import { RfFooter } from './RfFooter'
import { RfFx } from './RfFx'
import { ACTIVE_SKIN } from '@/ui/skin'
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n/locales'

const THEME_JS = "(function(){try{var t=localStorage.getItem('wyber-sg-theme');if(t==='dark'){document.currentScript.parentElement.setAttribute('data-theme','dark')}}catch(x){}})()"

/** A whole page in the refreshed language: skip link, compact bar (with the theme switch), main landmark, footer. Light by default; the visitor's saved dark choice is applied before first paint. */
export function RefreshFrame({ children, locale = DEFAULT_LOCALE, footerCta = true }: { children: ReactNode; locale?: Locale; footerCta?: boolean }) {
  return (
    <div className="rf" data-theme="light" data-skin={ACTIVE_SKIN} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_JS }} />
      <a className="rf-skip" href="#rf-main">Skip to content</a>
      <RfFx />
      <RfNav compact themeToggle />
      <main id="rf-main">{children}</main>
      <RfFooter locale={locale} cta={footerCta} />
    </div>
  )
}
