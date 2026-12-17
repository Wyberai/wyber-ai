import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

/**
 * The one button. Styles live in src/styles/signal.css (.sg-btn), so it takes the page's theme (light or dark) with no props.
 * Use inside any `.sg` surface. `href` renders a link, otherwise a <button>.
 *
 *   primary  ink pill, turns blue on hover (the default call to action)
 *   ghost    outlined pill, fills with ink on hover (secondary)
 *   accent   blue pill, turns ink on hover (use once per screen at most)
 */
type Common = { variant?: 'primary' | 'ghost' | 'accent'; size?: 'sm' | 'md' | 'lg'; arrow?: boolean; block?: boolean; children: ReactNode; className?: string }
type AsLink = Common & { href: string } & Omit<ComponentProps<typeof Link>, 'href' | 'className' | 'children'>
type AsButton = Common & { href?: undefined } & Omit<ComponentProps<'button'>, 'className' | 'children'>

const Arrow = () => (
  <svg className="sg-arr" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg>
)

export function Button(props: AsLink | AsButton) {
  const { variant = 'primary', size = 'md', arrow = false, block = false, children, className = '', ...rest } = props as Common & Record<string, unknown>
  const cls = ['sg-btn', variant === 'ghost' && 'sg-ghost', variant === 'accent' && 'sg-accent', size === 'sm' && 'sg-btn-sm', size === 'lg' && 'sg-btn-lg', block && 'sg-block', className].filter(Boolean).join(' ')
  const inner = <>{children}{arrow && <Arrow />}</>
  if ('href' in rest && typeof rest.href === 'string') {
    const { href, ...a } = rest as { href: string } & Record<string, unknown>
    return <Link href={href} className={cls} {...(a as object)}>{inner}</Link>
  }
  return <button type="button" className={cls} {...(rest as object)}>{inner}</button>
}
