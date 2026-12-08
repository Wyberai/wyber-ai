// Reads a WordPress site, from its export file (Tools → Export) or from its public REST address. Only words, links and
// pictures are taken, as plain data: no HTML, script, style or form from the old site ever reaches the new app.

export type Segment = { t: string; href?: string }
export type Block =
  | { kind: 'h2' | 'h3' | 'p' | 'quote'; parts: Segment[] }
  | { kind: 'ul' | 'ol'; items: Segment[][] }
  | { kind: 'img'; src: string; alt: string }

export interface WpPage { slug: string; title: string; blocks: Block[]; date?: string }
export interface WpSite { name: string; description: string; pages: WpPage[]; posts: WpPage[] }

export const MAX_PAGES = 40
export const MAX_POSTS = 40

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™', times: '×', rupee: '₹' }
export const decode = (s: string): string =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16) || 32))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) || 32))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)

const attr = (tag: string, name: string): string => decode(tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"|\\s${name}\\s*=\\s*'([^']*)'`, 'i'))?.slice(1).find(v => v !== undefined) ?? '')

/** Only addresses a visitor can safely be sent to. */
export const safeHref = (href: string): string => (/^(https?:\/\/|mailto:|tel:)/i.test(href.trim()) ? href.trim() : '')

function segments(inner: string): Segment[] {
  const out: Segment[] = []
  const push = (raw: string, href?: string) => {
    const t = decode(raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t\r\f]+/g, ' ').replace(/ ?\n ?/g, '\n')
    if (t) out.push(href ? { t, href } : { t })
  }
  let last = 0
  for (const m of inner.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
    push(inner.slice(last, m.index))
    push(m[1], safeHref(attr(m[0].slice(0, m[0].indexOf('>') + 1), 'href')) || undefined)
    last = m.index! + m[0].length
  }
  push(inner.slice(last))
  if (out.length) { out[0].t = out[0].t.replace(/^\s+/, ''); out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, '') }
  return out.filter(s => s.t)
}

/** WordPress page HTML, as plain blocks. */
export function toBlocks(html: string): Block[] {
  const clean = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|form|iframe|svg|button|select|textarea)\b[\s\S]*?<\/\1>/gi, ' ')
    // Page-builder shortcodes such as [vc_row] carry no words of their own.
    .replace(/\[\/?[a-z_][\w-]*(?:\s[^\]]*)?\/?\]/gi, ' ')
  const out: Block[] = []
  let loose = ''
  const flush = () => {
    // The classic editor stores paragraphs as blank-line separated text with no tags.
    for (const chunk of loose.split(/\n\s*\n|<\/?(?:div|section|article|figure|figcaption|table|tr|td|th|tbody|thead)\b[^>]*>/gi)) {
      const parts = segments(chunk)
      if (parts.length) out.push({ kind: 'p', parts })
    }
    loose = ''
  }
  const block = /<(h[1-6]|p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>|<img\b[^>]*>/gi
  let last = 0
  const image = (tag: string) => {
    const src = attr(tag, 'src')
    if (/^https?:\/\//i.test(src)) out.push({ kind: 'img', src, alt: attr(tag, 'alt') })
  }
  for (const m of clean.matchAll(block)) {
    loose += clean.slice(last, m.index)
    last = m.index! + m[0].length
    flush()
    if (!m[1]) { image(m[0]); continue }
    const tag = m[1].toLowerCase()
    const inner = m[2]
    if (tag === 'ul' || tag === 'ol') {
      const items = [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(li => segments(li[1])).filter(i => i.length)
      if (items.length) out.push({ kind: tag, items })
    } else {
      for (const img of inner.match(/<img\b[^>]*>/gi) ?? []) image(img)
      const parts = segments(inner)
      if (parts.length) out.push({ kind: tag === 'p' ? 'p' : tag === 'blockquote' ? 'quote' : tag <= 'h2' ? 'h2' : 'h3', parts })
    }
  }
  loose += clean.slice(last)
  flush()
  return out
}

export const slugOf = (s: string, fallback: string): string => decodeURIComponent(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || fallback

const unwrap = (s: string): string => {
  const cdata = s.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/)
  return cdata ? cdata[1] : decode(s)
}
const tagText = (xml: string, tag: string): string => unwrap(xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'))?.[1] ?? '')

const textOf = (p: WpPage) => p.blocks.map(b => ('parts' in b ? b.parts.map(s => s.t).join('') : '')).join(' ')

/** WordPress starts every site with a "Sample Page" and a "Hello world!" post. Left untouched, they are not the owner's words. */
function withoutStarters(site: WpSite): WpSite {
  const pages = site.pages.filter(p => !(p.slug === 'sample-page' && /^This is an example page\. It.s different from a blog post/.test(textOf(p))))
  const posts = site.posts.filter(p => !(p.slug === 'hello-world' && /^Welcome to WordPress\. This is your first post\./.test(textOf(p))))
  // A brand-new site has nothing else, and an empty website would be worse than the placeholders.
  return pages.length || posts.length ? { ...site, pages, posts } : site
}

/** The file from Tools → Export (WXR). */
export function parseWxr(xml: string): WpSite {
  if (!/<rss[\s>]/i.test(xml) || !/wordpress\.org\/export/i.test(xml)) throw new Error('That is not a WordPress export file. In WordPress, use Tools, then Export, then All content.')
  const head = xml.slice(0, xml.search(/<item[\s>]/i) === -1 ? xml.length : xml.search(/<item[\s>]/i))
  const site: WpSite = { name: tagText(head, 'title').trim(), description: tagText(head, 'description').trim(), pages: [], posts: [] }
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const type = tagText(item, 'wp:post_type').trim()
    if ((type !== 'page' && type !== 'post') || tagText(item, 'wp:status').trim() !== 'publish') continue
    const list = type === 'page' ? site.pages : site.posts
    const title = tagText(item, 'title').trim() || 'Untitled'
    list.push({ title, slug: slugOf(tagText(item, 'wp:post_name'), slugOf(title, `${type}-${list.length + 1}`)), blocks: toBlocks(tagText(item, 'content:encoded')), date: tagText(item, 'wp:post_date').slice(0, 10) || undefined })
  }
  site.pages = site.pages.slice(0, MAX_PAGES)
  site.posts = site.posts.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, MAX_POSTS)
  return withoutStarters(site)
}

type Rendered = { rendered?: string }
export interface WpRestItem { slug?: string; date?: string; title?: Rendered; content?: Rendered; menu_order?: number }

/** What the REST address returns, in the same shape as the export file. */
export function fromRest(info: { name?: string; description?: string }, pages: WpRestItem[], posts: WpRestItem[]): WpSite {
  const page = (i: WpRestItem, n: number): WpPage => {
    const title = decode((i.title?.rendered ?? '').replace(/<[^>]+>/g, '')).trim() || 'Untitled'
    return { title, slug: slugOf(i.slug ?? '', slugOf(title, `page-${n + 1}`)), blocks: toBlocks(i.content?.rendered ?? ''), date: i.date?.slice(0, 10) }
  }
  return withoutStarters({
    name: decode(info.name ?? '').trim(),
    description: decode(info.description ?? '').trim(),
    pages: [...pages].sort((a, b) => (a.menu_order ?? 0) - (b.menu_order ?? 0)).slice(0, MAX_PAGES).map(page),
    posts: posts.slice(0, MAX_POSTS).map(page),
  })
}
