import { safeSnapshot } from '@/lib/seo/safe-snapshot'
import { readFacts } from '@/lib/agent-ready/store'
import { withJsonLd } from '@/lib/agent-ready/facts'
import { createServiceClient } from '@/lib/supabase/server'
import { fixPlaceholderDomains } from '@/lib/seo/placeholder-domains'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { logDemoEvent } from '@/lib/gtm/events'
import { Metadata } from 'next'
import { cache } from 'react'
import { createTtlMemo } from '@/lib/ttl-memo'
import ReportButton from './ReportButton'
import InstallPrompt from './InstallPrompt'
import { SandboxedApp } from './SandboxedApp'
import AgentTools from './AgentTools'
import SiteConcierge from './SiteConcierge'

type Props = { params: Promise<{ slug: string }> }

// Pull SEO signals out of the generated app's <head> so the PUBLISHED page
// (what crawlers actually fetch) carries the app's real title/description/OG/
// structured-data — not the generic WyberAi shell. The app content itself stays
// in a sandboxed iframe for XSS safety; this hoists just the metadata up.
function metaContent(html: string, key: 'name' | 'property', val: string): string | undefined {
  const v = val.replace(/[:]/g, '\\$&')
  const re1 = new RegExp(`<meta[^>]+${key}=["']${v}["'][^>]+content=["']([^"']*)["']`, 'i')
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${key}=["']${v}["']`, 'i')
  return html.match(re1)?.[1] ?? html.match(re2)?.[1]
}

interface AppSeo {
  title?: string
  description?: string
  ogTitle?: string
  ogDescription?: string
  ogImage?: string
  ogType?: OgType
  jsonLd?: string
}

// Next.js validates openGraph.type against a fixed union and THROWS during
// metadata resolution on anything else — a generated restaurant app emitting
// og:type="restaurant.restaurant" crashed the whole published page (SSR throw →
// global error boundary). Scrape freely, but only ever hand Next a value it
// accepts; everything else falls back to 'website'.
type OgType = 'website' | 'article' | 'book' | 'profile'
const ALLOWED_OG_TYPES = new Set<OgType>(['website', 'article', 'book', 'profile'])
function safeOgType(raw?: string): OgType {
  const t = (raw ?? '').trim().toLowerCase()
  return ALLOWED_OG_TYPES.has(t as OgType) ? (t as OgType) : 'website'
}

function extractSeo(html: string): AppSeo {
  const decode = (s?: string) => s?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  return {
    title: decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim()),
    description: decode(metaContent(html, 'name', 'description')),
    ogTitle: decode(metaContent(html, 'property', 'og:title')),
    ogDescription: decode(metaContent(html, 'property', 'og:description')),
    ogImage: decode(metaContent(html, 'property', 'og:image')),
    ogType: safeOgType(decode(metaContent(html, 'property', 'og:type'))),
    jsonLd: html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]?.trim(),
  }
}

// Why there is nothing to show. "missing": no published page at this address (never published, or unpublished).
// "unreachable": we could not read it this time. Visitors are told which, and never that something is on its way.
type NoPage = 'missing' | 'unreachable'

// cache(): the title/description pass and the page itself share one load per visit, so each visit costs the database and
// storage half as much.
//
// Under a crowd that is still three reads per visitor, from the same database the editor runs on. So a successful load is also
// remembered in this server instance for a few seconds, and a burst of visits to one address shares a single load. Only a found page
// is kept (never "missing" or "unreachable"), so publishing shows at once and a recovered page returns on the next visit. The
// cost is that a republish or an unpublish can take up to PAGE_MEMO_SECONDS to reach a visitor served by an instance that already holds the page.
const PAGE_MEMO_SECONDS = 10
type Loaded = { id: string; name: string; html: string; ownerPlan: string; isDemo: boolean; snapshot: string | null } | NoPage
const pageMemo = createTtlMemo<Loaded>({ ttlMs: PAGE_MEMO_SECONDS * 1000, max: 40, keep: v => typeof v !== 'string', enabled: process.env.NODE_ENV !== 'test' })
const loadHtml = cache(async (slug: string): Promise<Loaded> => {
  try {
    return await pageMemo.get(slug, () => loadHtmlInner(slug))
  } catch {
    // A Supabase/storage failure must never crash the public page into the
    // platform error boundary (which bounces visitors to /login). Fall through
    // to a calm "try again" message instead.
    return 'unreachable'
  }
})

async function loadHtmlInner(slug: string): Promise<{ id: string; name: string; html: string; ownerPlan: string; isDemo: boolean; snapshot: string | null } | NoPage> {
  // Service client, not the session client: this is a PUBLIC page (anonymous
  // visitors, shared links, the mobile app's in-app browser). The `projects`
  // RLS policy doesn't grant anon SELECT on is_public rows, so the session
  // client returned null for everyone but the logged-in owner — the app then
  // showed its fallback message forever. Still filtered to
  // is_public=true, so no private project is ever readable here.
  const supabase = await createServiceClient()
  // maybeSingle: no matching row is an answer, so an error here means the lookup itself failed.
  const { data: project, error } = await supabase
    .from('projects')
    .select('id, name, user_id, is_demo')
    .eq('subdomain', slug)
    .eq('is_public', true)
    .maybeSingle()
  if (error) return 'unreachable'
  if (!project) return 'missing'
  // The three reads do not depend on each other, so they run together.
  const [{ data: fileData }, ownerPlan, snapshot, facts] = await Promise.all([
    supabase.storage.from('published-apps').download(`${project.id}/index.html`),
    // Owner's plan decides the "Built with WyberAi" badge (free = badge, paid =
    // clean app). RLS hides other users' profile rows from the session client,
    // so this lookup needs the service client; a failed lookup falls back to
    // 'free' — matching the profiles schema default — so the badge fails toward
    // showing, never toward silently removing a free-tier attribution.
    (async () => {
      try {
        const { data: owner } = await supabase.from('profiles').select('plan').eq('id', project.user_id).single()
        return owner?.plan ? String(owner.plan) : 'free'
      } catch { return 'free' }
    })(),
    // AI-search snapshot (Website projects, written by /api/publish) — the
    // rendered content as clean HTML for crawlers that don't run JS.
    (async (): Promise<string | null> => {
      try {
        const { data: snap } = await supabase.storage.from('published-apps').download(`${project.id}/snapshot.html`)
        // Checked before it goes into our own page: see lib/seo/safe-snapshot.ts.
        return snap ? safeSnapshot(await snap.text()) : null
      } catch { return null }
    })(),
    // What the page says about the business. When the site has no structured data of its own, these are added to it (below).
    readFacts(supabase as never, project.id),
  ])
  if (!fileData) return 'unreachable'
  return { id: project.id, name: project.name, html: withJsonLd(fixPlaceholderDomains(await fileData.text(), slug), facts), ownerPlan, isDemo: !!project.is_demo, snapshot }
}

const NO_PAGE: Record<NoPage, { title: string; detail: string }> = {
  missing: { title: 'This page isn’t available', detail: 'There is no published page at this address. It may have been unpublished, or the address may be wrong.' },
  unreachable: { title: 'This page can’t be loaded right now', detail: 'Please wait a moment, then reload.' },
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const loaded = await loadHtml(slug)
  // Nothing to show: keep it out of the index (it answers 200, so it would otherwise look like a real page).
  if (typeof loaded === 'string') return { title: NO_PAGE[loaded].title, description: NO_PAGE[loaded].detail, robots: { index: false, follow: false } }

  const seo = extractSeo(loaded.html)
  const title = seo.title || `${loaded.name} — Built with WyberAi`
  const description = seo.description || 'Built with WyberAi'
  // Not ${slug}.wyberai.app — that wildcard domain doesn't resolve, so the
  // canonical pointed search engines at a dead URL. This is the live address
  // /api/publish returns.
  const canonical = `https://wyberai.com/app/${slug}`
  // Generated apps rarely set their own og:image, so shared links used to
  // render as a bare URL. Fall back to the app's generated share card.
  const ogImage = seo.ogImage || `https://wyberai.com/api/og/app/${encodeURIComponent(slug)}`

  return {
    // absolute: the root layout's template would add " | WyberAi" to every customer's title. That pushed titles past 60
    // characters (57 to 69 on four live sites) and put our name in front of their customers in search results.
    title: { absolute: title },
    description,
    // Campaign demos are ~100 near-duplicate pages carrying real company names
    // with placeholder data — must never be indexed (thin/duplicate content +
    // brand-exposure risk). Cleared to a normal page once the founder claims it.
    ...(loaded.isDemo ? { robots: { index: false, follow: false } } : {}),
    alternates: { canonical, ...(loaded.snapshot ? { types: { 'text/markdown': `${canonical}/llms.txt` } } : {}) },
    // Each published app is its own PWA. Without these overrides the root
    // layout's metadata leaks here and this page advertises the PLATFORM's
    // manifest + icons — Chrome would offer to install "WyberAi" on top of a
    // user's app.
    manifest: `/app/${slug}/manifest.webmanifest`,
    icons: { icon: `/app/${slug}/pwa-icon-192.png`, apple: `/app/${slug}/pwa-icon-192.png` },
    appleWebApp: { capable: true, title: loaded.name, statusBarStyle: 'black-translucent' },
    openGraph: {
      title: seo.ogTitle || title,
      description: seo.ogDescription || description,
      url: canonical,
      type: seo.ogType ?? 'website',
      images: [{ url: ogImage, width: 1200, height: 630, alt: seo.ogTitle || title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: seo.ogTitle || title,
      description: seo.ogDescription || description,
      images: [ogImage],
    },
  }
}

export default async function PublishedAppPage({ params }: Props) {
  const { slug } = await params
  const loaded = await loadHtml(slug)

  // Nothing is published here (never was, or it was unpublished): a real 404, so crawlers and caches drop it. The words come from
  // not-found.tsx beside this file. "Could not load it right now" stays a normal page below, because that is temporary.
  if (loaded === 'missing') notFound()

  if (typeof loaded === 'string') {
    return (
      <main style={{ minHeight: '100vh', background: '#05080d', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24, fontFamily: 'var(--font-sans)', gap: 10 }}>
        <h1 style={{ color: '#e8eef7', fontSize: 20, fontWeight: 700, margin: 0 }}>{NO_PAGE[loaded].title}</h1>
        <p style={{ color: '#9aa8bb', fontSize: 14, lineHeight: 1.6, margin: 0, maxWidth: 360 }}>{NO_PAGE[loaded].detail}</p>
      </main>
    )
  }

  const { name, html, ownerPlan } = loaded

  // GTM funnel: record that this campaign demo was opened (fire-and-forget,
  // is_demo pages only so we don't log every published app).
  if (loaded.isDemo) {
    const h = await headers()
    logDemoEvent(createServiceClient(), { event: 'view', slug, ua: h.get('user-agent'), ref: h.get('referer') })
  }
  // Hoist the app's JSON-LD up to the real document so crawlers + rich results
  // see it (iframe/srcdoc structured data is not attributed to the page).
  // SECURITY: this runs in the wyberai.com origin (not the sandboxed iframe), so
  // the user-controlled block must be parsed + re-serialized as pure JSON and have
  // every "<" escaped — otherwise a crafted </script> payload could break out.
  let safeJsonLd: string | undefined
  const rawJsonLd = extractSeo(html).jsonLd
  if (rawJsonLd) {
    try { safeJsonLd = JSON.stringify(JSON.parse(rawJsonLd)).replace(/</g, '\\u003c') } catch { safeJsonLd = undefined }
  }

  return (
    <>
      {safeJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd }} />
      )}
      {/* Free-tier attribution — paid plans publish clean, unbranded apps. */}
      {ownerPlan === 'free' && (
        <div style={{ position: 'fixed', bottom: 6, right: 12, zIndex: 9999, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', padding: '5px 10px', borderRadius: 20, border: '1px solid rgba(255,255,255,0.08)' }}>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', fontFamily: 'var(--font-sans)' }}>Built with</span>
          {/* Attributed link — every free published app is an acquisition
              channel; utm+ref make it measurable in GA/PostHog. */}
          <a href={`https://wyberai.com/?utm_source=made-with-badge&utm_medium=badge&utm_campaign=${encodeURIComponent(slug)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, fontWeight: 700, color: '#0EA5E9', textDecoration: 'none', fontFamily: 'var(--font-sans)' }}>WyberAi</a>
        </div>
      )}
      {/* What non-JS clients (GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot…)
          read: the app's own rendered content, captured at publish by
          lib/seo/static-snapshot.ts and rebuilt from a tag/attribute
          allowlist. Browsers with JS never render <noscript>; it's the same
          content the app shows, so this is progressive enhancement, not
          cloaking. */}
      {loaded.snapshot && (
        <noscript dangerouslySetInnerHTML={{ __html: `<main>${loaded.snapshot}</main>` }} />
      )}
      {/* User-generated app, isolated from wyberai.com: opaque-origin iframe
          (no allow-same-origin) + a storage shim scoped to this app — see
          lib/published-app-sandbox.ts. It used to run with allow-same-origin,
          which let any published app read visitors' wyberai.com session. */}
      <SandboxedApp html={html} slug={slug} projectId={loaded.id} title={name} />
      {/* Reserved strip under the app for the Report button and the badge: they used to sit on top of the app's bottom tabs. */}
      <div aria-hidden style={{ position: 'fixed', left: 0, right: 0, bottom: 0, height: 36, background: '#0b0b0f', zIndex: 9998 }} />
      {/* UGC abuse-report control — required on every published app regardless of plan. */}
      <ReportButton slug={slug} />
      {/* Install pill — the shell is the top-level document Chrome reads the
          manifest from; the app HTML's own runtime is inert inside the iframe. */}
      <InstallPrompt />
      <AgentTools slug={slug} />
      <SiteConcierge slug={slug} />
    </>
  )
}
