import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { buildAppManifest } from '@/lib/pwa/manifest'
import { getOrCreateIcon } from '@/lib/pwa/icon'
import { snapshotToMarkdown } from '@/lib/seo/static-snapshot'
import { readActionList, readFacts, readFactsText, ACTIONS_HEADERS } from '@/lib/agent-ready/store'
import { factsToMarkdown } from '@/lib/agent-ready/facts'
import { conciergeAvailable, readSettings } from '@/lib/agent-ready/concierge/settings'
import { ownerIsPaid } from '@/lib/agent-ready/concierge/plan'

// PWA endpoints for published apps served on the MAIN domain
// (wyberai.com/app/{slug}). Each app is its own installable PWA on the shared
// origin — distinct manifest id/start_url/scope per slug. The subdomain /
// custom-domain path serves the equivalent via serve-custom-domain.
// Nothing was ever routed under /app/{slug}/* before, so unknown paths keep
// 404ing exactly as they did.
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string; pwa: string[] }> }) {
  const { slug, pwa } = await ctx.params
  const file = pwa.join('/')

  if (!['manifest.webmanifest', 'pwa-icon-192.png', 'pwa-icon-512.png', 'llms.txt', 'sitemap.xml', 'agent-actions.json', '.well-known/agent-actions.json', 'business-facts.json', 'concierge.json'].includes(file)) {
    return new NextResponse('Not found', { status: 404 })
  }

  // Public endpoint for public apps only — same visibility rule as the page.
  const supabase = await createServiceClient()
  const { data: project } = await supabase
    .from('projects')
    .select('id, name, thumbnail_url, user_id')
    .eq('subdomain', slug)
    .eq('is_public', true)
    .single()
  if (!project) return new NextResponse('Not found', { status: 404 })

  // What an assistant may do on this site (see lib/agent-ready). 404 until the site has been published with it.
  if (file === 'agent-actions.json' || file === '.well-known/agent-actions.json') {
    const text = await readActionList(supabase as never, project.id)
    return text ? new NextResponse(text, { headers: ACTIONS_HEADERS }) : new NextResponse('Not found', { status: 404 })
  }

  // Whether this site has an assistant for visitors, and how to reach it. 404 unless the platform and the owner both turned it on.
  if (file === 'concierge.json') {
    const s = conciergeAvailable() && (await ownerIsPaid(supabase, project.user_id)) ? await readSettings(supabase as never, project.id) : null
    if (!s?.enabled) return new NextResponse('Not found', { status: 404 })
    return NextResponse.json({ projectId: project.id, name: project.name, greeting: s.greeting }, { headers: { 'Cache-Control': 'public, max-age=300' } })
  }

  // What the site says about the business, as data (see lib/agent-ready/facts). 404 until the site has been published with it.
  if (file === 'business-facts.json') {
    const text = await readFactsText(supabase as never, project.id)
    return text ? new NextResponse(text, { headers: ACTIONS_HEADERS }) : new NextResponse('Not found', { status: 404 })
  }

  // sitemap.xml: valid for the URLs at or below /app/{slug}/, and owners can submit it in Search Console. robots.txt is
  // deliberately NOT served here: crawlers only read robots.txt at the root of a host, so one under /app/{slug}/ would be
  // ignored. On a custom domain the owner's own host serves it.
  if (file === 'sitemap.xml') {
    const loc = `https://wyberai.com/app/${slug}`
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${loc}</loc></url>\n</urlset>\n`
    return new NextResponse(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } })
  }

  // llms.txt — a Markdown summary AI assistants can read directly, built from
  // the publish-time snapshot (Website projects; see lib/seo/static-snapshot).
  if (file === 'llms.txt') {
    const { data: snap } = await supabase.storage.from('published-apps').download(`${project.id}/snapshot.html`)
    if (!snap) return new NextResponse('Not found', { status: 404 })
    const facts = await readFacts(supabase as never, project.id)
    const body = `# ${project.name}

> https://wyberai.com/app/${slug}

${facts ? factsToMarkdown(facts) + '\n' : ''}${snapshotToMarkdown(await snap.text())}
`
    return new NextResponse(body, {
      headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
    })
  }

  if (file === 'manifest.webmanifest') {
    const base = `/app/${slug}`
    const manifest = buildAppManifest(project, {
      startUrl: base,
      id: base,
      scope: base,
      iconBase: `${base}/`,
    })
    return NextResponse.json(manifest, {
      headers: {
        'Content-Type': 'application/manifest+json',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  }

  const size = file === 'pwa-icon-512.png' ? 512 : 192
  const png = await getOrCreateIcon(supabase, project, size)
  return new NextResponse(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
