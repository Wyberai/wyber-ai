/**
 * Which pages may switch to the light theme. Everything else stays dark (it was designed dark-only and uses colours that are
 * unreadable on light). A family joins this list when it has been migrated to the app colour tokens AND passes
 * `npm run ui:contrast` in both themes. See docs/ui-monthly/README.md.
 */
export const LIGHT_READY_PREFIXES: string[] = [
  '/dev', // review harness for the signed-in screens
  // Public pages whose colours all come from the app tokens and that pass `npm run ui:contrast` in both themes (Dec 2026 crawl).
  '/docs', '/learn', '/vs', '/connectors', '/changelog', '/community', '/community-programs', '/complexity-guide', '/consult', '/designers',
  '/founders', '/marketers', '/gallery', '/templates', '/build', '/agents', '/press', '/use-cases', '/lovable-alternatives', '/ecommerce', '/mcp',
  '/security', '/privacy', '/terms', '/cookies', '/dpa', '/contact', '/status', '/org-landing', '/affiliates', '/india-consult', '/us-consulting', '/uae-consult',
  // Signed-in app (Dec 2026): migrated to tokens; verified in the /dev sandbox, both themes.
  '/dashboard', '/project', '/clients', '/settings', '/onboarding', '/credits', '/org', '/api-keys', '/flows', '/employees', '/marketplace/sell', '/affiliate/dashboard', '/desk',
  // Public pages crawled in both themes (Dec 2026): refreshed marketing pages and sign-up / payment flows.
  '/', '/about', '/pricing', '/agencies', '/blog', '/login', '/signup', '/setup-call', '/pay', '/quote', '/brief',
  '/marketplace', '/create', '/ai-employees', '/gtm', '/affiliate', '/vibe-cup', '/mfa', '/coming-soon', '/byos', '/verify', '/delete-account', '/maintenance', '/unsubscribe',
  '/what-is-wyberai', '/solve', '/tools', '/websites', '/workflows', '/showcase', '/independence-day', '/premier-league',
]

export function lightAllowed(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return LIGHT_READY_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'))
}

/** Signed-in app pages: they get the app look (display headings, soft cards, button feel) through body[data-app-surface]. */
export const APP_SURFACE_PREFIXES: string[] = ['/dev', '/dashboard', '/project', '/clients', '/settings', '/onboarding', '/credits', '/org', '/api-keys', '/flows', '/employees', '/marketplace/sell', '/affiliate/dashboard', '/mfa', '/desk']
export function isAppSurface(pathname: string | null | undefined): boolean {
  return !!pathname && APP_SURFACE_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'))
}
