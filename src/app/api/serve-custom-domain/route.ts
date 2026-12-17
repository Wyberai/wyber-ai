import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { buildAppManifest } from '@/lib/pwa/manifest'
import { readActionList, readFacts, readFactsText, ACTIONS_HEADERS } from '@/lib/agent-ready/store'
import { factsToMarkdown, withJsonLd } from '@/lib/agent-ready/facts'
import { getOrCreateIcon } from '@/lib/pwa/icon'
import { snapshotToMarkdown } from '@/lib/seo/static-snapshot'

// Paths with dedicated handling on a published app's origin. Everything else
// falls through to the existing behavior (serve index.html) — these MUST stay
// exact matches so no custom-domain route that worked before changes behavior.
const PWA_PATHS = new Set(['/manifest.webmanifest', '/pwa-icon-192.png', '/pwa-icon-512.png'])

// What a visitor sees when there is no page to show. Our own error text is never sent to visitors.
function visitorPage(title: string, text: string, status: number) {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:16px/1.6 system-ui,sans-serif;background:#fafafa;color:#18181b;text-align:center;padding:24px"><main><h1 style="font-size:20px;margin:0 0 8px">${title}</h1><p style="margin:0;color:#52525b">${text}</p></main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  )
}
const missing = () => visitorPage("This page isn't available", 'It may have been taken down, or the address may be wrong.', 404)
const unreachable = () => visitorPage("This page can't be loaded right now", 'Please reload in a moment.', 503)

// Hosts that carry a WyberAi sign-in. Customer pages are never served on them.
const isOurHost = (host: string) => host === 'wyberai.com' || host.endsWith('.wyberai.com') || host.endsWith('.vercel.app') || host === 'localhost' || host === '127.0.0.1'

export async function GET(req: NextRequest) {
  // SECURITY: this serves a customer's own page, with its own scripts, as a normal web page. It must therefore only ever answer on that customer's
  // domain. The domain is taken from the address the visitor actually used, never from the query string: with "?domain=" anyone could have made
  // wyberai.com serve their page, which would then run inside a visitor's signed-in WyberAi session.
  const raw = (req.headers.get('host') ?? '').toLowerCase().replace(/:d+$/, '')
  if (isOurHost(raw)) return missing()

  if (!raw) return new NextResponse('Not found', { status: 404 })

  // Normalize: lowercase, strip port. Users connect either the apex or the www
  // variant, so match both — visitors reach the app from either host.
  const domain = raw.toLowerCase().replace(/:\d+$/, '')
  const variants = domain.startsWith('www.')
    ? [domain, domain.slice(4)]
    : [domain, `www.${domain}`]

  try {
    const admin = await createAdminClient()

    const { data: projects, error: lookupError } = await admin
      .from('projects')
      .select('id, name, files, thumbnail_url')
      .in('custom_domain', variants)
      .eq('custom_domain_verified', true)
      .eq('is_public', true)
      .limit(1)

    const project = projects?.[0]
    if (lookupError) { console.error('[custom-domain] lookup failed:', lookupError); return unreachable() }
    if (!project) return missing()

    // PWA endpoints on the app's own origin. The proxy rewrites EVERY path on
    // a custom domain here, so /manifest.webmanifest and the icons must be
    // answered explicitly — otherwise they'd get index.html back.
    const path = req.nextUrl.searchParams.get('path') || '/'
    if (PWA_PATHS.has(path)) {
      if (path === '/manifest.webmanifest') {
        const manifest = buildAppManifest(project, {
          startUrl: '/',
          id: '/',
          scope: '/',
          iconBase: '/',
        })
        return NextResponse.json(manifest, {
          headers: {
            'Content-Type': 'application/manifest+json',
            'Cache-Control': 'public, max-age=3600',
            'Access-Control-Allow-Origin': '*',
          },
        })
      }
      const size = path === '/pwa-icon-512.png' ? 512 : 192
      const png = await getOrCreateIcon(admin, project, size)
      return new NextResponse(new Uint8Array(png), {
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
        },
      })
    }

    // What an assistant may do on this site (see lib/agent-ready).
    if (path === '/agent-actions.json' || path === '/.well-known/agent-actions.json') {
      const text = await readActionList(admin as never, project.id)
      return text ? new NextResponse(text, { headers: ACTIONS_HEADERS }) : new NextResponse('Not found', { status: 404 })
    }

    if (path === '/business-facts.json' || path === '/.well-known/business-facts.json') {
      const text = await readFactsText(admin as never, project.id)
      return text ? new NextResponse(text, { headers: ACTIONS_HEADERS }) : new NextResponse('Not found', { status: 404 })
    }

    // AI-search files on the app's own origin. Without these, /robots.txt
    // and /llms.txt fell through to index.html like every other path.
    if (path === '/robots.txt') {
      return new NextResponse('User-agent: *\nAllow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } })
    }
    const { data: snapFile } = await admin.storage.from('published-apps').download(`${project.id}/snapshot.html`)
    const snapshot = snapFile ? await snapFile.text() : null
    if (path === '/llms.txt') {
      if (!snapshot) return new NextResponse('Not found', { status: 404 })
      const facts = await readFacts(admin as never, project.id)
      return new NextResponse(`# ${project.name}

${facts ? factsToMarkdown(facts) + '\n' : ''}${snapshotToMarkdown(snapshot)}
`, {
        headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      })
    }

    // Get built HTML from Supabase Storage
    const { data: fileData, error: fileError } = await admin.storage
      .from('published-apps')
      .download(`${project.id}/index.html`)

    if (!fileData) {
      if (fileError && !/not.?found/i.test(fileError.message)) { console.error('[custom-domain] page read failed:', fileError); return unreachable() }
      return missing()
    }

    let html = await fileData.text()
    // A site with no structured data of its own gets the ones built from what it says (only facts found on the page).
    html = withJsonLd(html, await readFacts(admin as never, project.id))
    // Same AI-search snapshot /app/[slug] serves: rendered content for
    // crawlers that don't run JS, inside <noscript> (see static-snapshot.ts).
    if (snapshot) {
      const block = `<noscript><main>${snapshot}</main></noscript>`
      html = html.includes('</body>') ? html.replace('</body>', `${block}</body>`) : html + block
    }

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html',
        'X-Frame-Options': 'ALLOWALL',
        'Access-Control-Allow-Origin': '*',
      }
    })
  } catch (err: any) {
    console.error('[custom-domain] failed:', err)
    return unreachable()
  }
}
