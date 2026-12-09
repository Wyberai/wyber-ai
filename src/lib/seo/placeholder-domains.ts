// Generated sites carry made-up addresses such as https://dental-clinic-example.com/ in canonical, og:url, og:image and
// JSON-LD (18 Nov 2026: five occurrences on a live site). A canonical pointing at a domain that does not exist tells search
// engines to ignore the real page, and the og:image link is broken. On a published page the real address is known, so the
// placeholders are replaced with it. Only absolute URLs are touched; an email such as you@example.com is left alone.

const PLACEHOLDER_HOST = /https?:\/\/[a-z0-9.-]*example\.(?:com|org|net)/gi

export function fixPlaceholderDomains(html: string, slug: string, origin = 'https://wyberai.com'): string {
  const page = `${origin}/app/${encodeURIComponent(slug)}`
  const ogImage = `${origin}/api/og/app/${encodeURIComponent(slug)}`
  return html
    // a placeholder image file (og.svg, og.png) becomes the generated share card
    .replace(new RegExp(`${PLACEHOLDER_HOST.source}\\/[^"'\\s<>]*og[^"'\\s<>]*\\.(?:svg|png|jpe?g|webp)`, 'gi'), ogImage)
    // any other placeholder URL becomes the published address
    .replace(new RegExp(`${PLACEHOLDER_HOST.source}\\/?`, 'gi'), `${page}/`)
}

// A download or a push has no real address to put in, so anything pointing at a made-up one is taken out. A bare
// example.com is left alone: it is what a person types on purpose, and what the app's own sample links use.
const MADE_UP = /https?:\/\/[a-z0-9.-]*[a-z0-9][.-]example\.(?:com|org|net)/i

function withoutMadeUp(value: unknown): unknown {
  if (typeof value === 'string') return MADE_UP.test(value) ? undefined : value
  if (Array.isArray(value)) return value.map(withoutMadeUp).filter(v => v !== undefined)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withoutMadeUp(v)]).filter(([, v]) => v !== undefined))
  return value
}

export function stripPlaceholderAddresses(path: string, text: string): string {
  if (!MADE_UP.test(text)) return text
  if (/\.html?$/i.test(path)) {
    return text
      .replace(/<(?:link|meta)\b[^>]*>[ \t]*(?:\r?\n)?/gi, tag => (MADE_UP.test(tag) ? '' : tag))
      .replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, json, close) => {
        try { return open + JSON.stringify(withoutMadeUp(JSON.parse(json))).replace(/</g, '\\u003c') + close } catch { return all }
      })
  }
  if (/(^|\/)sitemap\.xml$/i.test(path)) return text.replace(/\s*<url>[\s\S]*?<\/url>/gi, block => (MADE_UP.test(block) ? '' : block))
  if (/(^|\/)(robots|llms)\.txt$/i.test(path)) return text.split('\n').filter(line => !MADE_UP.test(line)).join('\n')
  return text
}

/** The same for a whole set of project files, keeping each value's shape. */
export function stripPlaceholderFiles<T extends Record<string, { content?: string } | string>>(files: T): T {
  return Object.fromEntries(Object.entries(files).map(([path, v]) => {
    const text = typeof v === 'string' ? v : v?.content ?? ''
    const clean = stripPlaceholderAddresses(path, text)
    return [path, clean === text ? v : typeof v === 'string' ? clean : { ...v, content: clean }]
  })) as T
}
