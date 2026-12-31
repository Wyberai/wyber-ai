import { NextResponse, type NextRequest } from 'next/server'
import { NON_ENGLISH_LOCALES } from '@/lib/i18n/locales'
import { OWNER_COOKIE, isOwnerToken } from '@/lib/owner-preview'
import { isProtectedPath } from '@/lib/route-gate'
import { publicSupabaseKey } from '@/lib/supabase/keys'

export async function proxy(request: NextRequest) {
  const rawPath = request.nextUrl.pathname

  // Tech Expo Gujarat: wyberai.com/Gujaratexpo (any capitalisation) -> /gujaratexpo.
  // Done here, not in next.config.js, because redirect sources match
  // case-insensitively there and a case-only redirect would loop forever.
  if (/^\/gujaratexpo\/?$/i.test(rawPath) && rawPath !== '/gujaratexpo') {
    const url = request.nextUrl.clone()
    url.pathname = '/gujaratexpo'
    return NextResponse.redirect(url)
  }

  // ── Site-wide maintenance gate (temporary, flip MAINTENANCE_MODE off when
  // done) ──────────────────────────────────────────────────────────────────
  // Deliberately does NOT touch /app/ (other users' already-published apps),
  // /m/ (shareable mobile previews), /api/ (payment webhooks, cron jobs, MCP
  // consumer — real scheduled/external traffic that has nothing to do with
  // new signups and must keep running), or static assets — only the
  // marketing site, auth, dashboard, and builder are gated. The owner cookie
  // (same one /api/owner-preview already sets) bypasses this entirely so
  // work can continue on the live site while everyone else sees the
  // upgrading page.
  if (process.env.MAINTENANCE_MODE === 'true') {
    const isExempt =
      rawPath.startsWith('/app/') ||
      rawPath.startsWith('/m/') ||
      rawPath.startsWith('/api/') ||
      rawPath.startsWith('/_next') ||
      rawPath.startsWith('/maintenance') ||
      rawPath.includes('.')
    if (!isExempt) {
      const isOwner = await isOwnerToken(request.cookies.get(OWNER_COOKIE)?.value)
      if (!isOwner) {
        const url = request.nextUrl.clone()
        url.pathname = '/maintenance'
        url.search = ''
        return NextResponse.rewrite(url)
      }
    }
  }
  // The inventory demo (and its API) is the owner's alone: it was public, in an old design, with its access code in the source.
  // Unlock a browser with /api/owner-preview?key=…; everyone else gets the normal "not found" page.
  if (/^\/(app|api)\/inventory(\/|$)/i.test(rawPath) && !(await isOwnerToken(request.cookies.get(OWNER_COOKIE)?.value))) {
    const url = request.nextUrl.clone()
    url.pathname = '/not-available'
    url.search = ''
    return NextResponse.rewrite(url, { status: 404 })
  }

  // Locale-prefixed public pages (app/[locale]/vs/..., .../blog/..., etc.) must
  // pass the SAME public-path allowlist below as their English /vs/... siblings —
  // otherwise /hi/vs/lovable doesn't match startsWith('/vs') and falls through
  // to the auth gate, bouncing an anonymous visitor to /login on a page that
  // has no auth requirement at all. Strip a real locale prefix before checking.
  const localePrefixMatch = rawPath.match(/^\/(hi|kn|te|ta)(\/.*|$)/)
  const path = localePrefixMatch && (NON_ENGLISH_LOCALES as readonly string[]).includes(localePrefixMatch[1])
    ? (localePrefixMatch[2] || '/')
    : rawPath
  const host = (request.headers.get('host') || '').toLowerCase().replace(/:\d+$/, '')

  // Handle custom domains — if the host is not wyberai.com, serve the published app
  const isWyberDomain = host.includes('wyberai.com') || host.includes('vercel.app') || host.includes('localhost')
  
  if (!isWyberDomain && host.includes('.')) {
    // Custom domain request — rewrite to /api/serve-custom-domain
    const url = new URL(
      `/api/serve-custom-domain?domain=${encodeURIComponent(host)}&path=${encodeURIComponent(rawPath)}`,
      request.url
    )
    return NextResponse.rewrite(url)
  }

  // Skip everything that is clearly public
  if (
    path.startsWith('/auth') ||
    path.startsWith('/api/') ||
    path.startsWith('/_next') ||
    path.startsWith('/login') ||
    path.startsWith('/signup') ||
    path.startsWith('/pricing') ||
    path.startsWith('/websites') ||
    path.startsWith('/gallery') ||
    path.startsWith('/components') ||
    path.startsWith('/agents') ||
    path.startsWith('/flows') ||
    path.startsWith('/templates') ||
    path.startsWith('/community') ||
    path.startsWith('/privacy') ||
    path.startsWith('/terms') ||
    path.startsWith('/dpa') ||
    path.startsWith('/delete-account') ||
    path.startsWith('/status') ||
    path.startsWith('/vs') ||
    path.startsWith('/lovable-alternatives') ||
    path.startsWith('/use-cases') ||
    // Programmatic-SEO "build a ___ app" pages — public marketing surface.
    path.startsWith('/build') ||
    // "Build your own software" — paste a tool's URL, pick features, get a quote.
    // Top of an ad/outbound funnel, so anonymous visitors must reach it.
    path.startsWith('/byos') ||
    // The three answer pages behind the homepage's question (Signal design). Anonymous visitors land here.
    (process.env.NEXT_PUBLIC_DEV_SANDBOX === '1' && path.startsWith('/dev/')) ||
    path === '/solve' ||
    path === '/create' ||
    path === '/agencies' ||
    // Paid-traffic / cold-email landing page — must stay public, anonymous
    // ad and outbound clicks land here before any account exists.
    path.startsWith('/ecommerce') ||
    path.startsWith('/employees') ||
    path.startsWith('/blog') ||
    path.startsWith('/contact') ||
    // Custom software enquiry form: visitors have no account. Posts to /api/enquiry.
    path === '/enquire' ||
    path.startsWith('/press') ||
    path.startsWith('/what-is-wyberai') ||
    path.startsWith('/cookies') ||
    path.startsWith('/security') ||
    path.startsWith('/changelog') ||
    path.startsWith('/setup-call') ||
    // Free founder consultation landing page — ad traffic, must be public.
    path.startsWith('/consult') ||
    // US "juggling five different apps" dashboard-scoping-call landing page —
    // ad traffic (scripts/meta-ad-us-founder-call.mjs), must be public.
    path.startsWith('/us-consulting') ||
    // India layoff-anxiety carousel campaign's own tracking URL for the same
    // /consult page (scripts/meta-ad-india-layoff.mjs), must be public.
    path.startsWith('/india-consult') ||
    // UAE campaign's own tracking URL for the same /consult page, must be public.
    path.startsWith('/uae-consult') ||
    // Tech Expo Gujarat booth-meeting landing page — Meta/LinkedIn/email ad
    // traffic, must be public. Its form posts to /api/expo-lead.
    path.startsWith('/gujaratexpo') ||
    // A client's private quote link (/quote/<unguessable token>): clients are not
    // signed in. The page itself 404s for anything that is not a real, sent quote.
    path.startsWith('/quote/') ||
    // A freelancer's client fills in an intake brief at /brief/<unguessable token> before they have any account.
    path.startsWith('/brief/') ||
    // An app's safety-check page (/trust/<signed address>), for whoever its owner sends it to.
    path.startsWith('/trust/') ||
    // A client's private preview of a project (/preview/<unguessable token>): clients are not signed in.
    path.startsWith('/preview/') ||
    path.startsWith('/try/') ||
    // A sign-up email from a customer's app lands here: that person has no account with us.
    path === '/email-confirmed' ||
    path.startsWith('/complexity-guide') ||
    path.startsWith('/learn') ||
    path.startsWith('/coming-soon') ||
    path.startsWith('/org-landing') ||
    path.startsWith('/pay') ||
    path.startsWith('/connectors') ||
    path.startsWith('/mcp') ||
    path.startsWith('/tools') ||
    // Public verify page a published app's security badge links to — anonymous
    // visitors clicking it must never be bounced to /login.
    path.startsWith('/verify') ||
    // OAuth consent page handles its own auth: it redirects to /login preserving
    // the FULL authorization query in `next`. The generic gate below would strip
    // those params (next=pathname only), breaking the consent flow.
    path.startsWith('/oauth') ||
    // /mfa is the 2FA step-up page itself — must be reachable at aal1, or the
    // enforcement below would redirect it to itself forever.
    path.startsWith('/mfa') ||
    path.startsWith('/founders') ||
    path.startsWith('/marketers') ||
    path.startsWith('/designers') ||
    path.startsWith('/affiliates') ||
    path.startsWith('/challenge') ||
    // Wyber Premier League (formerly the Weekly Build Challenge at /challenge,
    // which now 301s here) — ad traffic, public landing page.
    path.startsWith('/premier-league') ||
    // Independence Day contest — ad traffic, public landing page.
    path.startsWith('/independence-day') ||
    // Public browse + detail pages, AND /marketplace/sell — that page enforces
    // its own login redirect so a signed-out visitor sees a clean bounce with
    // `next` preserved, instead of the generic gate below stripping it.
    path.startsWith('/marketplace') ||
    path.startsWith('/community-programs') ||
    path.startsWith('/about') ||
    path === '/careers' ||
    path.startsWith('/credits') ||
    path.startsWith('/docs') ||
    path.startsWith('/p/') ||
    path.startsWith('/app/') ||
    // Shareable, phone-framed mobile preview (/m/<projectId>) — public by design
    // so a link can be opened/tested by anyone, like a published app.
    path.startsWith('/m/') ||
    path.startsWith('/unsubscribe') ||
    // Client-facing sales demos (e.g. /showcase/glocal-electronics) — sent to
    // prospects who have no account, must be public.
    path.startsWith('/showcase') ||
    // Client delivery pages (src/app/client/[slug]) — sent to a paying
    // client who has no WyberAi account, must be public.
    path.startsWith('/client/') ||
    path === '/' ||
    path.includes('.')
  ) {
    return NextResponse.next()
  }

  // Not a known sign-in-only area: let Next.js answer (a real public page, or a proper 404) instead of bouncing the
  // visitor to /login. See src/lib/route-gate.ts.
  if (!isProtectedPath(path)) return NextResponse.next()

  // Protected routes: /dashboard, /project/*, /onboarding, /settings
  try {
    const { createServerClient } = await import('@supabase/ssr')
    let response = NextResponse.next({ request })

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      publicSupabaseKey()!,
      {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (cookies) => {
            cookies.forEach(({ name, value }) => request.cookies.set(name, value))
            response = NextResponse.next({ request })
            cookies.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            )
          },
        },
      }
    )

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      const url = request.nextUrl.clone()
      url.pathname = path === '/desk' || path.startsWith('/desk/') ? '/desk/login' : '/login'
      url.searchParams.set('next', rawPath)
      return NextResponse.redirect(url)
    }

    // 2FA login gate. Keyed on the mfa_enabled flag, which is set ONLY once a
    // user has BOTH a verified factor AND recovery codes — so enforcement can
    // never apply to someone without a way back in. If the flag/column is absent
    // (migration not applied) the read yields false and the gate stays off.
    // Everything here is fail-open: an MFA hiccup must never lock out the app.
    try {
      // Only someone with a verified second factor can be asked for it, so everyone else skips two extra lookups on every
      // page they open. If the factor list is not on the user object, the check below runs as before.
      const hasFactor = user.factors === undefined ? true : user.factors.some(f => f.status === 'verified')
      const { data: prof } = hasFactor ? await supabase.from('profiles').select('mfa_enabled').eq('id', user.id).single() : { data: null }
      if (prof?.mfa_enabled) {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal && aal.currentLevel === 'aal1' && aal.nextLevel === 'aal2') {
          const url = request.nextUrl.clone()
          const dest = rawPath + (request.nextUrl.search || '')
          url.pathname = '/mfa'
          url.search = ''
          url.searchParams.set('next', dest)
          return NextResponse.redirect(url)
        }
      }
    } catch { /* fail open — never block the app on an MFA check error */ }

    return response
  } catch (err) {
    console.error('Proxy error:', err)
    return NextResponse.next()
  }
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/project/:path*',
    '/onboarding/:path*',
    '/settings/:path*',
    '/((?!_next/static|_next/image|favicon\\.ico).*)',
  ],
}
