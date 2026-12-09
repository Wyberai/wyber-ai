// A read WordPress site, written as a WyberAi website. The words live in one data file, so they are easy to change, and
// are shown as text (never as HTML).
import type { Block, WpPage, WpSite } from './read'

type Files = Record<string, { path: string; content: string; language: string }>

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** JSON that is also safe to sit inside a script: no literal "<". */
const json = (v: unknown) => JSON.stringify(v, null, 2).replace(/</g, '\\u003c')

const HOME_NAMES = ['home', 'home-page', 'front-page', 'welcome']

export function homeOf(site: WpSite): WpPage | undefined {
  return site.pages.find(p => HOME_NAMES.includes(p.slug)) ?? site.pages[0]
}

export function picturesIn(site: WpSite): string[] {
  const out = new Set<string>()
  for (const page of [...site.pages, ...site.posts]) for (const b of page.blocks) if (b.kind === 'img') out.add(b.src)
  return [...out]
}

/** Points every picture at where it is now kept; one that could not be copied keeps its old address. */
export function withPictureAddresses(site: WpSite, moved: Record<string, string>): WpSite {
  const swap = (b: Block): Block => (b.kind === 'img' && moved[b.src] ? { ...b, src: moved[b.src] } : b)
  return { ...site, pages: site.pages.map(p => ({ ...p, blocks: p.blocks.map(swap) })), posts: site.posts.map(p => ({ ...p, blocks: p.blocks.map(swap) })) }
}

const APP = `import { useEffect, useState } from 'react'
import { SITE, type Block, type Page, type Segment } from './content'

const pageAt = () => decodeURIComponent(window.location.hash.replace(/^#\\/?/, ''))

function Words({ parts }: { parts: Segment[] }) {
  return <>{parts.map((s, i) => s.href ? <a key={i} href={s.href} className="text-primary underline underline-offset-4" rel="noopener noreferrer">{s.t}</a> : <span key={i}>{s.t}</span>)}</>
}

function Body({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-5">
      {blocks.map((b, i) => {
        if (b.kind === 'img') return <img key={i} src={b.src} alt={b.alt} loading="lazy" className="h-auto w-full rounded-xl border border-border" />
        if (b.kind === 'ul' || b.kind === 'ol') {
          const List = b.kind
          return <List key={i} className={(b.kind === 'ul' ? 'list-disc' : 'list-decimal') + ' space-y-2 pl-6 leading-relaxed text-muted-foreground'}>{b.items.map((item, n) => <li key={n}><Words parts={item} /></li>)}</List>
        }
        if (b.kind === 'h2') return <h2 key={i} className="pt-6 text-2xl font-semibold tracking-tight text-foreground"><Words parts={b.parts} /></h2>
        if (b.kind === 'h3') return <h3 key={i} className="pt-3 text-xl font-semibold text-foreground"><Words parts={b.parts} /></h3>
        if (b.kind === 'quote') return <blockquote key={i} className="border-l-4 border-primary pl-4 text-lg italic text-foreground"><Words parts={b.parts} /></blockquote>
        return <p key={i} className="whitespace-pre-line leading-relaxed text-muted-foreground"><Words parts={b.parts} /></p>
      })}
    </div>
  )
}

export default function App() {
  const [at, setAt] = useState(pageAt())
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const change = () => { setAt(pageAt()); setOpen(false); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])

  const post = SITE.posts.find((p: Page) => 'blog/' + p.slug === at)
  const page = post ?? SITE.pages.find((p: Page) => p.slug === at) ?? SITE.pages.find((p: Page) => p.slug === SITE.home)
  const blog = at === 'blog' || (!at && SITE.pages.length === 0 && SITE.posts.length > 0)
  const links = [
    ...SITE.pages.filter((p: Page) => p.slug !== SITE.home).map((p: Page) => ({ href: '#/' + p.slug, label: p.title })),
    ...(SITE.posts.length ? [{ href: '#/blog', label: 'Blog' }] : []),
  ]

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <a href="#/" className="text-lg font-semibold tracking-tight">{SITE.name}</a>
          {links.length > 0 ? <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm md:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button> : null}
          <nav aria-label="Pages" className={(open ? 'flex' : 'hidden') + ' w-full flex-col gap-3 md:flex md:w-auto md:flex-row md:flex-wrap md:gap-6'}>
            {links.map(l => <a key={l.href} href={l.href} className="text-sm text-muted-foreground hover:text-foreground">{l.label}</a>)}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-12">
        {blog ? (
          <>
            <h1 className="text-4xl font-semibold tracking-tight">Blog</h1>
            <ul className="mt-8 divide-y divide-border">
              {SITE.posts.map((p: Page) => <li key={p.slug} className="py-4"><a href={'#/blog/' + p.slug} className="text-lg font-medium hover:text-primary">{p.title}</a>{p.date ? <p className="text-sm text-muted-foreground">{p.date}</p> : null}</li>)}
            </ul>
          </>
        ) : page ? (
          <article>
            <h1 className="text-4xl font-semibold tracking-tight">{page.title}</h1>
            {post && post.date ? <p className="mt-2 text-sm text-muted-foreground">{post.date}</p> : null}
            <div className="mt-8"><Body blocks={page.blocks} /></div>
          </article>
        ) : <p className="text-muted-foreground">{SITE.description}</p>}
      </main>
      <footer className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground">© {new Date().getFullYear()} {SITE.name}</footer>
    </div>
  )
}
`

const CSS = `@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --background: 40 33% 98%;
  --foreground: 222 30% 12%;
  --card: 0 0% 100%;
  --card-foreground: 222 30% 12%;
  --primary: 221 70% 42%;
  --primary-foreground: 0 0% 100%;
  --secondary: 40 25% 93%;
  --secondary-foreground: 222 30% 12%;
  --muted: 40 25% 93%;
  --muted-foreground: 222 12% 38%;
  --accent: 40 25% 90%;
  --accent-foreground: 222 30% 12%;
  --destructive: 0 70% 45%;
  --destructive-foreground: 0 0% 100%;
  --border: 40 18% 86%;
  --input: 40 18% 82%;
  --ring: 221 70% 42%;
}
`

export function wordPressProject(site: WpSite): Files {
  const home = homeOf(site)
  const name = site.name || home?.title || 'My website'
  const description = site.description || `${name} website`
  const data = { name, description, home: home?.slug ?? '', pages: site.pages, posts: site.posts }
  const file = (path: string, content: string, language: string) => ({ path, content, language })
  const out = [
    file('index.html', `<!DOCTYPE html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${escapeHtml(name)}</title>\n    <meta name="description" content="${escapeHtml(description.slice(0, 160))}" />\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`, 'html'),
    file('src/main.tsx', `import React from 'react'\nimport ReactDOM from 'react-dom/client'\nimport App from './App'\nimport './index.css'\n\nReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)\n`, 'typescript'),
    file('src/content.ts', `// The words and pictures of your site. Change them here.\nexport type Segment = { t: string; href?: string }\nexport type Block =\n  | { kind: 'h2' | 'h3' | 'p' | 'quote'; parts: Segment[] }\n  | { kind: 'ul' | 'ol'; items: Segment[][] }\n  | { kind: 'img'; src: string; alt: string }\nexport interface Page { slug: string; title: string; blocks: Block[]; date?: string }\n\nexport const SITE: { name: string; description: string; home: string; pages: Page[]; posts: Page[] } = ${json(data)}\n`, 'typescript'),
    file('src/App.tsx', APP, 'typescript'),
    file('src/index.css', CSS, 'css'),
  ]
  return Object.fromEntries(out.map(f => [f.path, f]))
}
