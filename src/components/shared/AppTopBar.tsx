'use client'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { WyberLogo } from './WyberLogo'
import { ThemeToggle } from './ThemeToggle'

/** The one top bar for signed-in pages (org, clients, AI employees, affiliate…): same height, logo and theme switch as the site's
 *  public bar, with each page's own actions on the right. Styled in src/styles/app-redesign.css (.app-topbar). */
export function AppTopBar({ children, home = '/dashboard' }: { children?: ReactNode; home?: string }) {
  return (
    <header className="app-topbar">
      <Link href={home} className="app-topbar-logo" aria-label="WyberAi home"><WyberLogo markSize={22} /></Link>
      <div className="app-topbar-r">
        {children}
        <ThemeToggle size={34} />
      </div>
    </header>
  )
}
