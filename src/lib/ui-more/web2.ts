import { piece, MARKETING, type Piece, type PieceCategory, type WebKind } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 8, kinds: WebKind[] = MARKETING): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds, credits, blurb, usage }, source.split('FOCUS').join(FOCUS))
const BTN = 'inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS'
const FIELD = 'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS'
const POSTS = `[{ image: 'sample-0', title: 'How often should a bicycle be serviced?', excerpt: 'It depends on how far you ride and where. Here is a simple rule you can use.', tag: 'Care', date: '12 March', read: '4 min' }, { image: 'sample-1', title: 'Five signs your brakes need attention', excerpt: 'Squeals, soft levers and longer stops all mean something. Learn which.', tag: 'Safety', date: '2 March', read: '3 min' }, { image: 'sample-2', title: 'Choosing your first commuter bike', excerpt: 'Frame, gears and tyres, without the jargon.', tag: 'Buying', date: '20 February', read: '6 min' }, { image: 'sample-3', title: 'Monsoon riding without the misery', excerpt: 'Mudguards, lights and a few habits that keep you dry and safe.', tag: 'Care', date: '9 February', read: '5 min' }]`
const PTYPE = String.raw`type BgPost = { title: string; excerpt?: string; tag?: string; date?: string; read?: string; image?: string; href?: string }`

const bl = mk('Blog and news', 'Blog')
export const BLOG: Piece[] = [
  bl('BlogFeaturedAndList', 'one big post and a short list', 'The newest post large with its picture, and the next four as a plain list beside it.', `<BlogFeaturedAndList title="From the workshop" posts={${POSTS}} />`, PTYPE + String.raw`
export function BlogFeaturedAndList({ title = 'From the workshop', posts = [] }: { title?: string; posts?: BgPost[] }) {
  const [first, ...rest] = posts
  return (
    <MoreWrap><MoreHead title={title} />{first && <div className="mt-10 grid gap-10 md:grid-cols-12"><a href={first.href ?? '#post'} className="group md:col-span-7 FOCUS"><div className="aspect-[16/10] overflow-hidden rounded-2xl bg-muted">{first.image && <img src={first.image} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />}</div><p className="mt-4 font-mono text-xs text-muted-foreground">{first.tag} · {first.date}</p><h3 className="mt-2 font-display text-3xl leading-tight text-foreground group-hover:underline md:text-4xl">{first.title}</h3><p className="mt-2 text-base text-muted-foreground">{first.excerpt}</p></a><ul className="divide-y divide-border border-y border-border md:col-span-5">{rest.slice(0, 4).map(p => <li key={p.title}><a href={p.href ?? '#post'} className="block py-5 transition-colors hover:bg-muted/40 FOCUS"><p className="font-mono text-xs text-muted-foreground">{p.tag} · {p.read}</p><h3 className="mt-1 text-lg leading-snug text-foreground">{p.title}</h3></a></li>)}</ul></div>}</MoreWrap>
  )
}`),
  bl('BlogThreeCards', 'three cards', 'Three post cards, each with a picture, a topic, the title, a line and the reading time.', `<BlogThreeCards title="Latest articles" posts={${POSTS}} />`, String.raw`
export function BlogThreeCards({ title = 'Latest articles', description, posts = [] }: { title?: string; description?: string; posts?: BgPost[] }) {
  return (
    <MoreWrap><MoreHead title={title} description={description} /><div className="mt-10 grid gap-6 md:grid-cols-3">{posts.slice(0, 3).map(p => <article key={p.title} className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card"><a href={p.href ?? '#post'} className="aspect-[16/10] bg-muted FOCUS" aria-label={p.title}>{p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</a><div className="flex flex-1 flex-col p-6"><p className="font-mono text-xs text-primary">{p.tag}</p><h3 className="mt-2 font-display text-2xl leading-snug text-foreground"><a href={p.href ?? '#post'} className="hover:underline FOCUS">{p.title}</a></h3><p className="mt-2 flex-1 text-sm text-muted-foreground">{p.excerpt}</p><p className="mt-4 text-xs text-muted-foreground">{p.date} · {p.read} read</p></div></article>)}</div></MoreWrap>
  )
}`),
  bl('BlogMagazineGrid', 'a magazine front page', 'One wide post, two tall ones and a text-only one, packed together like a magazine.', `<BlogMagazineGrid title="Stories" posts={${POSTS}} />`, String.raw`
export function BlogMagazineGrid({ title = 'Stories', posts = [] }: { title?: string; posts?: BgPost[] }) {
  const [a, b, c, d] = posts
  const img = (p?: BgPost) => <div className="h-full min-h-[10rem] bg-muted">{p?.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</div>
  const cap = (p?: BgPost, big?: boolean) => p && <div className="p-5"><p className="font-mono text-xs text-muted-foreground">{p.tag}</p><h3 className={cn('mt-1 font-display leading-snug text-foreground', big ? 'text-3xl' : 'text-xl')}>{p.title}</h3></div>
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid gap-4 md:grid-cols-4 md:grid-rows-2">{a && <a href={a.href ?? '#post'} className="grid overflow-hidden rounded-2xl border border-border bg-card md:col-span-2 md:row-span-2 md:grid-rows-[1fr_auto] FOCUS">{img(a)}{cap(a, true)}</a>}{b && <a href={b.href ?? '#post'} className="grid overflow-hidden rounded-2xl border border-border bg-card md:col-span-2 md:grid-cols-2 FOCUS">{img(b)}{cap(b)}</a>}{c && <a href={c.href ?? '#post'} className="overflow-hidden rounded-2xl border border-border bg-card FOCUS">{cap(c)}</a>}{d && <a href={d.href ?? '#post'} className="rounded-2xl bg-foreground text-background FOCUS"><div className="p-5"><p className="font-mono text-xs opacity-70">{d.tag}</p><h3 className="mt-1 font-display text-xl leading-snug">{d.title}</h3></div></a>}</div></MoreWrap>
  )
}`, 9),
  bl('BlogTextIndex', 'titles only, by year', 'A plain index of every post: the date, the title and the topic, grouped by year.', `<BlogTextIndex title="All posts" years={[{ year: '2026', posts: ${POSTS} }, { year: '2025', posts: [{ title: 'Why we write down every repair', tag: 'Behind the scenes', date: '14 Nov' }] }]} />`, String.raw`
export function BlogTextIndex({ title = 'All posts', years = [] }: { title?: string; years?: { year: string; posts: BgPost[] }[] }) {
  return (
    <MoreWrap><MoreHead title={title} />{years.map(y => <section key={y.year} className="mt-10 grid gap-4 md:grid-cols-[6rem_1fr]"><h3 className="font-display text-3xl text-muted-foreground">{y.year}</h3><ul className="divide-y divide-border border-y border-border">{y.posts.map(p => <li key={p.title}><a href={p.href ?? '#post'} className="group grid grid-cols-[5.5rem_1fr] items-baseline gap-4 py-4 sm:grid-cols-[6rem_1fr_auto] FOCUS"><span className="text-sm tabular-nums text-muted-foreground">{p.date}</span><span className="text-lg text-foreground group-hover:underline">{p.title}</span><span className="hidden text-sm text-muted-foreground sm:block">{p.tag}</span></a></li>)}</ul></section>)}</MoreWrap>
  )
}`, 6),
  bl('BlogCategoryFilter', 'filter posts by topic', 'Topic chips above a grid of posts that narrows to the one you choose.', `<BlogCategoryFilter title="Read about" posts={${POSTS}} />`, String.raw`
export function BlogCategoryFilter({ title = 'Read about', posts = [] }: { title?: string; posts?: BgPost[] }) {
  const tags = ['All', ...Array.from(new Set(posts.map(p => p.tag ?? 'More')))]
  const [on, setOn] = useState('All')
  const shown = posts.filter(p => on === 'All' || p.tag === on)
  return (
    <MoreWrap><MoreHead title={title} /><div role="group" aria-label="Topic" className="mt-6 flex flex-wrap gap-2">{tags.map(t => <button key={t} type="button" aria-pressed={on === t} onClick={() => setOn(t)} className={cn('h-9 rounded-full border px-4 text-sm transition-colors FOCUS', on === t ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground hover:bg-muted')}>{t}</button>)}</div><div className="mt-8 grid gap-6 sm:grid-cols-2" aria-live="polite">{shown.map(p => <a key={p.title} href={p.href ?? '#post'} className="rounded-2xl border border-border bg-card p-6 transition-colors hover:border-foreground FOCUS"><p className="font-mono text-xs text-primary">{p.tag}</p><h3 className="mt-2 font-display text-xl text-foreground">{p.title}</h3><p className="mt-2 text-sm text-muted-foreground">{p.excerpt}</p></a>)}</div></MoreWrap>
  )
}`),
  bl('BlogArticleHeader', 'the top of an article', 'The title, a line under it, who wrote it, when, how long it takes to read and a large picture.', `<BlogArticleHeader tag="Care" title="How often should a bicycle be serviced?" standfirst="It depends on how far you ride and where. Here is a rule you can use." author="Dev Patel" date="12 March 2026" read="4 min read" />`, String.raw`
export function BlogArticleHeader({ tag, title = 'How often should a bicycle be serviced?', standfirst, author = 'Dev Patel', date = '12 March 2026', read = '4 min read', image }: { tag?: string; title?: string; standfirst?: string; author?: string; date?: string; read?: string; image?: string }) {
  return (
    <MoreWrap className="pb-8 md:pb-12"><div className="mx-auto max-w-3xl">{tag && <p className="font-mono text-xs text-primary">{tag}</p>}<h1 className="mt-3 font-display text-[clamp(2.25rem,5vw,4rem)] leading-[1.05] tracking-tight text-foreground">{title}</h1>{standfirst && <p className="mt-5 text-xl leading-relaxed text-muted-foreground">{standfirst}</p>}<div className="mt-8 flex items-center gap-3 border-y border-border py-4 text-sm"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(author)}</span><span className="text-foreground">{author}</span><span className="text-muted-foreground">{date} · {read}</span></div></div><div className="mx-auto mt-10 aspect-[16/8] max-w-5xl overflow-hidden rounded-2xl bg-muted">{image && <img src={image} alt="" className="h-full w-full object-cover" />}</div></MoreWrap>
  )
}`, 8),
  bl('BlogAuthorBox', 'about the writer', 'A box at the end of an article with the writer\'s picture, a line about them and where to find more.', `<BlogAuthorBox name="Dev Patel" role="Head mechanic" bio="Dev has fixed bicycles for twenty years and writes down what he learns." />`, String.raw`
export function BlogAuthorBox({ name = 'Dev Patel', role = 'Head mechanic', bio, image, href = '#author', more = 'More from Dev' }: { name?: string; role?: string; bio?: string; image?: string; href?: string; more?: string }) {
  return (
    <aside className="mx-auto flex max-w-3xl flex-wrap items-start gap-5 rounded-2xl border border-border bg-card p-6"><span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-display text-xl text-foreground">{image ? <img src={image} alt="" className="h-full w-full object-cover" /> : moreInitials(name)}</span><div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">Written by</p><p className="text-lg font-medium text-foreground">{name}<span className="ml-2 text-sm font-normal text-muted-foreground">{role}</span></p><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{bio}</p><a href={href} className="mt-3 inline-flex items-center gap-1 text-sm text-foreground underline underline-offset-4 FOCUS">{more}<IcArrowRight className="h-4 w-4" aria-hidden="true" /></a></div></aside>
  )
}`, 6),
  bl('BlogRelatedThree', 'keep reading', 'Three small related posts at the end of an article, each with a topic and a title.', `<BlogRelatedThree posts={${POSTS}} />`, String.raw`
export function BlogRelatedThree({ title = 'Keep reading', posts = [] }: { title?: string; posts?: BgPost[] }) {
  return (
    <MoreWrap className="border-t border-border"><h2 className="font-display text-2xl text-foreground">{title}</h2><ul className="mt-6 grid gap-6 md:grid-cols-3">{posts.slice(0, 3).map(p => <li key={p.title}><a href={p.href ?? '#post'} className="group block FOCUS"><div className="aspect-[3/2] overflow-hidden rounded-xl bg-muted">{p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</div><p className="mt-3 font-mono text-xs text-muted-foreground">{p.tag}</p><h3 className="mt-1 text-lg leading-snug text-foreground group-hover:underline">{p.title}</h3></a></li>)}</ul></MoreWrap>
  )
}`, 6),
  bl('BlogReadingBar', 'a bar that fills as you read', 'A thin bar fixed to the top of the page that fills as the reader scrolls through the article.', `<div className="h-72 overflow-y-auto rounded-2xl border border-border p-6"><BlogReadingBar /><div className="space-y-4 text-base text-muted-foreground">{Array.from({ length: 14 }).map((_, i) => <p key={i}>Scroll this box and watch the bar at the top fill as you read. A long article is easier to finish when you can see how far you are.</p>)}</div></div>`, String.raw`
export function BlogReadingBar({ target }: { target?: React.RefObject<HTMLElement | null> }) {
  const [p, setP] = useState(0)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const scroller: HTMLElement | Window = target?.current ?? (bar.current?.closest('[class*="overflow-y"]') as HTMLElement | null) ?? window
    const on = () => { const el = scroller instanceof Window ? document.documentElement : scroller; const max = el.scrollHeight - el.clientHeight; setP(max > 0 ? Math.min(1, el.scrollTop / max) : 0) }
    on(); scroller.addEventListener('scroll', on, { passive: true })
    return () => scroller.removeEventListener('scroll', on)
  }, [target])
  return <div ref={bar} role="progressbar" aria-label="Reading progress" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} className="sticky top-0 z-10 -mx-6 -mt-6 mb-6 h-1 bg-muted"><div className="h-full bg-primary" style={{ width: p * 100 + '%' }} /></div>
}`, 5),
  bl('BlogNewsDates', 'news with the date on the left', 'Short news items with the date on the left and the story on the right, newest first.', `<BlogNewsDates title="News" items={[{ date: '12 Mar 2026', title: 'We have opened a second workshop in Kothrud', text: 'Same team, same promise, closer to you.' }, { date: '2 Feb 2026', title: 'Winter hours until the end of the month', text: 'We close at 6 pm from Monday to Saturday.' }, { date: '15 Dec 2025', title: 'Thank you for 13 years', text: 'A note from all of us.' }]} />`, String.raw`
export function BlogNewsDates({ title = 'News', items = [] }: { title?: string; items?: { date: string; title: string; text?: string; href?: string }[] }) {
  return (
    <MoreWrap><div className="grid gap-10 md:grid-cols-12"><MoreHead title={title} className="md:col-span-4" /><ul className="divide-y divide-border border-y border-border md:col-span-8">{items.map(i => <li key={i.title} className="grid gap-2 py-6 sm:grid-cols-[8rem_1fr] sm:gap-6"><time className="font-mono text-xs text-muted-foreground sm:pt-1.5">{i.date}</time><div><h3 className="text-xl text-foreground"><a href={i.href ?? '#news'} className="hover:underline FOCUS">{i.title}</a></h3><p className="mt-1 text-base text-muted-foreground">{i.text}</p></div></li>)}</ul></div></MoreWrap>
  )
}`, 6),
  bl('BlogPullQuote', 'a quote set into the article', 'A large quote that stands out in the middle of an article, with the name of who said it.', `<BlogPullQuote quote="A bicycle that is fixed once and fixed well will outlast three that are fixed quickly." by="Dev Patel, head mechanic" />`, String.raw`
export function BlogPullQuote({ quote, by }: { quote?: string; by?: string }) {
  return (
    <figure className="mx-auto my-10 max-w-3xl border-y-2 border-foreground py-10 text-center"><blockquote className="font-display text-[clamp(1.75rem,3.6vw,2.75rem)] leading-[1.2] tracking-tight text-foreground">&ldquo;{quote}&rdquo;</blockquote>{by && <figcaption className="mt-5 text-sm text-muted-foreground">{by}</figcaption>}</figure>
  )
}`, 5),
  bl('BlogShareBar', 'share this article', 'Buttons to copy the link or send the article by WhatsApp or email, with a small thanks when copied.', `<BlogShareBar title="How often should a bicycle be serviced?" url="/blog/servicing" />`, String.raw`
export function BlogShareBar({ title = 'How often should a bicycle be serviced?', url = '' }: { title?: string; url?: string }) {
  const [done, setDone] = useState(false)
  const link = url || (typeof location !== 'undefined' ? location.href : '')
  const wa = 'https://wa.me/?text=' + encodeURIComponent(title + ' ' + link)
  const mail = 'mailto:?subject=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(link)
  const b = 'inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm text-foreground transition-colors hover:bg-muted FOCUS'
  return (
    <div className="flex flex-wrap items-center gap-3"><span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><IcShare2 className="h-4 w-4" aria-hidden="true" />Share</span><a href={wa} target="_blank" rel="noopener noreferrer" className={b}>WhatsApp</a><a href={mail} className={b}><IcMail className="h-4 w-4" aria-hidden="true" />Email</a><button type="button" onClick={() => { try { navigator.clipboard?.writeText(link) } catch { /* not allowed here */ } setDone(true); setTimeout(() => setDone(false), 1800) }} className={b}>{done ? <IcCheck className="h-4 w-4 text-primary" aria-hidden="true" /> : <IcLink2 className="h-4 w-4" aria-hidden="true" />}{done ? 'Link copied' : 'Copy link'}</button></div>
  )
}`, 4),
]

const gl = mk('Galleries and work', 'Gallery')
const SHOTS = `[{ image: 'sample-0', caption: 'Kitchen, Baner', tag: 'Kitchens' }, { image: 'sample-1', caption: 'Wardrobe, Aundh', tag: 'Wardrobes' }, { image: 'sample-2', caption: 'Study, Kothrud', tag: 'Studies' }, { image: 'sample-3', caption: 'Kitchen, Wakad', tag: 'Kitchens' }, { image: 'sample-4', caption: 'Living room, Pune', tag: 'Living' }, { image: 'sample-5', caption: 'Wardrobe, Baner', tag: 'Wardrobes' }]`
const GTYPE = String.raw`type GlShot = { caption: string; tag?: string; image?: string }`
export const GALLERIES: Piece[] = [
  gl('GalleryMasonryColumns', 'columns of different heights', 'Pictures in columns of different heights with a caption on each, like a mood board.', `<GalleryMasonryColumns title="Recent work" shots={${SHOTS}} />`, GTYPE + String.raw`
export function GalleryMasonryColumns({ title = 'Recent work', shots = [] }: { title?: string; shots?: GlShot[] }) {
  const h = ['aspect-[4/5]', 'aspect-square', 'aspect-[3/4]', 'aspect-[5/4]']
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 gap-4 sm:columns-2 lg:columns-3">{shots.map((s, i) => <figure key={i} className="mb-4 break-inside-avoid"><div className={cn('overflow-hidden rounded-2xl bg-muted', h[i % h.length])}>{s.image && <img src={s.image} alt={s.caption} className="h-full w-full object-cover" />}</div><figcaption className="mt-2 text-sm text-muted-foreground">{s.caption}</figcaption></figure>)}</div></MoreWrap>
  )
}`),
  gl('GalleryFilterTabs', 'filter by type of work', 'A grid of work with tabs above it, so a visitor can see just kitchens or just wardrobes.', `<GalleryFilterTabs title="Our work" shots={${SHOTS}} />`, String.raw`
export function GalleryFilterTabs({ title = 'Our work', shots = [] }: { title?: string; shots?: GlShot[] }) {
  const tags = ['All', ...Array.from(new Set(shots.map(s => s.tag ?? 'More')))]
  const [on, setOn] = useState('All')
  const shown = shots.filter(s => on === 'All' || s.tag === on)
  return (
    <MoreWrap><div className="flex flex-wrap items-end justify-between gap-4"><MoreHead title={title} /><div role="tablist" className="flex flex-wrap gap-1">{tags.map(t => <button key={t} type="button" role="tab" aria-selected={on === t} onClick={() => setOn(t)} className={cn('h-9 rounded-full px-4 text-sm transition-colors FOCUS', on === t ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>{t}</button>)}</div></div><div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3" aria-live="polite">{shown.map((s, i) => <figure key={s.caption + i} className="group"><div className="aspect-[4/3] overflow-hidden rounded-xl bg-muted">{s.image && <img src={s.image} alt={s.caption} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />}</div><figcaption className="mt-2 text-sm text-foreground">{s.caption}</figcaption></figure>)}</div></MoreWrap>
  )
}`),
  gl('GalleryViewerGrid', 'a grid that opens a large view', 'Small pictures; pressing one opens it large with arrows, a caption and Escape to close.', `<GalleryViewerGrid title="Gallery" shots={${SHOTS}} />`, String.raw`
export function GalleryViewerGrid({ title = 'Gallery', shots = [] }: { title?: string; shots?: GlShot[] }) {
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => { if (at === null) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); else if (e.key === 'ArrowRight') setAt(a => a === null ? a : (a + 1) % shots.length); else if (e.key === 'ArrowLeft') setAt(a => a === null ? a : (a - 1 + shots.length) % shots.length) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [at, shots.length])
  const cur = at === null ? null : shots[at]
  return (
    <MoreWrap><MoreHead title={title} /><ul className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-4">{shots.map((s, i) => <li key={i}><button type="button" onClick={() => setAt(i)} aria-label={'Open ' + s.caption} className="block aspect-square w-full overflow-hidden rounded-xl bg-muted transition-opacity hover:opacity-90 FOCUS">{s.image && <img src={s.image} alt="" className="h-full w-full object-cover" />}</button></li>)}</ul>
      {cur && <div role="dialog" aria-modal="true" aria-label={cur.caption} className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-foreground/90 p-4" onClick={() => setAt(null)}><div className="flex aspect-[4/3] w-full max-w-3xl items-center justify-center overflow-hidden rounded-2xl bg-muted" onClick={e => e.stopPropagation()}>{cur.image ? <img src={cur.image} alt={cur.caption} className="h-full w-full object-contain" /> : <span className="text-sm text-muted-foreground">{cur.caption}</span>}</div><p className="mt-4 text-sm text-background">{cur.caption} · {(at ?? 0) + 1} of {shots.length}</p><div className="mt-3 flex gap-2" onClick={e => e.stopPropagation()}><button type="button" aria-label="Previous" onClick={() => setAt(((at ?? 0) - 1 + shots.length) % shots.length)} className="flex h-10 w-10 items-center justify-center rounded-full bg-background text-foreground FOCUS"><IcArrowLeft className="h-4 w-4" aria-hidden="true" /></button><button type="button" aria-label="Next" onClick={() => setAt(((at ?? 0) + 1) % shots.length)} className="flex h-10 w-10 items-center justify-center rounded-full bg-background text-foreground FOCUS"><IcArrowRight className="h-4 w-4" aria-hidden="true" /></button><button type="button" aria-label="Close" onClick={() => setAt(null)} className="flex h-10 w-10 items-center justify-center rounded-full bg-background text-foreground FOCUS"><IcX className="h-4 w-4" aria-hidden="true" /></button></div></div>}</MoreWrap>
  )
}`, 9),
  gl('GalleryProjectRows', 'projects as rows, picture on hover', 'Projects as large rows with the year and the client, and a picture that follows the pointer.', `<GalleryProjectRows title="Selected projects" rows={[{ year: '2026', name: 'Green Leaf Cafe', kind: 'Booking and menu' }, { year: '2025', name: 'Bright Tuition', kind: 'Fees and reminders' }, { year: '2025', name: 'Patel Movers', kind: 'Quotes and tracking' }, { year: '2024', name: 'Sharma Electricals', kind: 'Catalogue and orders' }]} />`, String.raw`
export function GalleryProjectRows({ title = 'Selected projects', rows = [] }: { title?: string; rows?: { year: string; name: string; kind: string; image?: string; href?: string }[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  return (
    <MoreWrap><MoreHead title={title} /><ul className="relative mt-10 border-t border-foreground" onMouseMove={e => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPos({ x: e.clientX - r.left, y: e.clientY - r.top }) }} onMouseLeave={() => setHover(null)}>{rows.map((r, i) => <li key={r.name} onMouseEnter={() => setHover(i)}><a href={r.href ?? '#project'} className="grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-4 border-b border-border py-6 transition-colors hover:bg-muted/50 md:px-3 FOCUS"><span className="font-mono text-xs text-muted-foreground">{r.year}</span><span className="font-display text-[clamp(1.5rem,3.4vw,2.75rem)] leading-tight text-foreground">{r.name}</span><span className="hidden text-sm text-muted-foreground sm:block">{r.kind}</span></a></li>)}{hover !== null && <div aria-hidden="true" className="pointer-events-none absolute z-10 hidden h-40 w-56 -translate-y-1/2 overflow-hidden rounded-xl bg-muted shadow-lg md:block" style={{ left: pos.x + 24, top: pos.y }}>{rows[hover].image ? <img src={rows[hover].image} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-sm text-muted-foreground">{rows[hover].name}</span>}</div>}</ul></MoreWrap>
  )
}`, 9),
  gl('GallerySnapStrip', 'a strip you swipe or press along', 'A row of large pictures that snap into place as you swipe, with arrows to step along.', `<GallerySnapStrip title="On the road" shots={${SHOTS}} />`, String.raw`
export function GallerySnapStrip({ title = 'On the road', shots = [] }: { title?: string; shots?: GlShot[] }) {
  const ref = useRef<HTMLUListElement>(null)
  const go = (d: number) => ref.current?.scrollBy({ left: d * (ref.current.clientWidth * 0.8), behavior: 'smooth' })
  return (
    <MoreWrap className="overflow-hidden"><div className="flex items-end justify-between gap-4"><MoreHead title={title} /><div className="flex gap-2"><button type="button" aria-label="Back" onClick={() => go(-1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted FOCUS"><IcArrowLeft className="h-4 w-4" aria-hidden="true" /></button><button type="button" aria-label="Forward" onClick={() => go(1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted FOCUS"><IcArrowRight className="h-4 w-4" aria-hidden="true" /></button></div></div><ul ref={ref} className="mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4">{shots.map((s, i) => <li key={i} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-[30%]"><div className="aspect-[4/5] overflow-hidden rounded-2xl bg-muted">{s.image && <img src={s.image} alt={s.caption} className="h-full w-full object-cover" />}</div><p className="mt-2 text-sm text-muted-foreground">{s.caption}</p></li>)}</ul></MoreWrap>
  )
}`, 8),
  gl('GalleryBigAndTwo', 'one large and two small', 'One large picture beside two small ones stacked, for a featured project.', `<GalleryBigAndTwo title="Featured project" caption="A full kitchen rebuilt in eleven days" shots={${SHOTS}} />`, String.raw`
export function GalleryBigAndTwo({ title = 'Featured project', caption, shots = [] }: { title?: string; caption?: string; shots?: GlShot[] }) {
  const box = (s?: GlShot, c?: string) => <div className={cn('overflow-hidden rounded-2xl bg-muted', c)}>{s?.image && <img src={s.image} alt={s.caption} className="h-full w-full object-cover" />}</div>
  return (
    <MoreWrap><MoreHead title={title} />{caption && <p className="mt-3 text-lg text-muted-foreground">{caption}</p>}<div className="mt-8 grid gap-4 md:grid-cols-12">{box(shots[0], 'aspect-[4/3] md:col-span-8 md:aspect-auto md:min-h-[26rem]')}<div className="grid grid-cols-2 gap-4 md:col-span-4 md:grid-cols-1">{box(shots[1], 'aspect-[4/3]')}{box(shots[2], 'aspect-[4/3]')}</div></div></MoreWrap>
  )
}`, 7),
  gl('GalleryCaptionTags', 'pictures with a caption and tags', 'A grid where each picture has a title, a line and small tags under it.', `<GalleryCaptionTags title="Projects" items={[{ image: 'sample-0', caption: 'Green Leaf Cafe', text: 'Table booking and menu', tags: ['Booking', 'Menu'] }, { image: 'sample-1', caption: 'Bright Tuition', text: 'Fee reminders for parents', tags: ['Payments', 'SMS'] }, { image: 'sample-2', caption: 'Patel Movers', text: 'Instant quotes', tags: ['Quotes'] }]} />`, String.raw`
export function GalleryCaptionTags({ title = 'Projects', items = [] }: { title?: string; items?: { caption: string; text?: string; tags?: string[]; image?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid gap-8 md:grid-cols-3">{items.map(it => <article key={it.caption}><div className="aspect-[4/3] overflow-hidden rounded-2xl bg-muted">{it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}</div><h3 className="mt-4 font-display text-2xl text-foreground">{it.caption}</h3><p className="mt-1 text-sm text-muted-foreground">{it.text}</p><ul className="mt-3 flex flex-wrap gap-2">{(it.tags ?? []).map(t => <li key={t} className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground">{t}</li>)}</ul></article>)}</div></MoreWrap>
  )
}`),
  gl('GalleryPolaroids', 'pinned photographs, slightly tilted', 'Photographs with a white border and a handwritten-style line, each tilted a little.', `<GalleryPolaroids title="Moments" shots={${SHOTS}} />`, String.raw`
export function GalleryPolaroids({ title = 'Moments', shots = [] }: { title?: string; shots?: GlShot[] }) {
  const tilt = ['-rotate-2', 'rotate-1', 'rotate-2', '-rotate-1']
  return (
    <MoreWrap><MoreHead title={title} center /><ul className="mt-12 grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3">{shots.slice(0, 6).map((s, i) => <li key={i} className={cn('mx-auto w-full max-w-[16rem] bg-card p-3 pb-5 shadow-md transition-transform hover:rotate-0', tilt[i % tilt.length])} style={{ border: '1px solid hsl(var(--border))' }}><div className="aspect-square overflow-hidden bg-muted">{s.image && <img src={s.image} alt={s.caption} className="h-full w-full object-cover" />}</div><p className="mt-3 text-center font-display text-lg italic text-foreground">{s.caption}</p></li>)}</ul></MoreWrap>
  )
}`, 7),
  gl('GallerySquareFeed', 'a square feed with a hover cover', 'Nine square pictures like a social feed, each with a cover and a short line when pointed at.', `<GallerySquareFeed title="From our feed" handle="@spokeandchain" shots={[...${SHOTS}, ...${SHOTS}.slice(0, 3)]} />`, String.raw`
export function GallerySquareFeed({ title = 'From our feed', handle = '@spokeandchain', shots = [] }: { title?: string; handle?: string; shots?: GlShot[] }) {
  return (
    <MoreWrap><div className="flex items-end justify-between gap-4"><MoreHead title={title} /><span className="text-sm text-muted-foreground">{handle}</span></div><ul className="mt-8 grid grid-cols-3 gap-1.5 md:gap-3">{shots.slice(0, 9).map((s, i) => <li key={i}><a href="#latest" className="group relative block aspect-square overflow-hidden rounded-lg bg-muted FOCUS">{s.image && <img src={s.image} alt="" className="h-full w-full object-cover" />}<span className="absolute inset-0 flex items-center justify-center bg-foreground/60 p-2 text-center text-xs text-background opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{s.caption}</span></a></li>)}</ul></MoreWrap>
  )
}`, 7),
  gl('GalleryProjectFacts', 'a project with its facts beside the pictures', 'A project page block: facts on a side panel (client, year, what was done) and the pictures stacked down the right.', `<GalleryProjectFacts title="Green Leaf Cafe" facts={[{ label: 'Client', value: 'Green Leaf Cafe' }, { label: 'Year', value: '2026' }, { label: 'What we did', value: 'Booking, menu and reminders' }, { label: 'Result', value: '2x online bookings' }]} shots={${SHOTS}} />`, String.raw`
export function GalleryProjectFacts({ title = 'Green Leaf Cafe', facts = [], shots = [] }: { title?: string; facts?: { label: string; value: string }[]; shots?: GlShot[] }) {
  return (
    <MoreWrap><div className="grid gap-10 md:grid-cols-12"><aside className="md:col-span-4"><div className="md:sticky md:top-24"><h2 className="font-display text-4xl text-foreground">{title}</h2><dl className="mt-8 divide-y divide-border border-y border-border">{facts.map(f => <div key={f.label} className="py-3.5"><dt className="text-xs text-muted-foreground">{f.label}</dt><dd className="mt-0.5 text-base text-foreground">{f.value}</dd></div>)}</dl></div></aside><div className="space-y-4 md:col-span-8">{shots.slice(0, 3).map((s, i) => <div key={i} className="aspect-[16/10] overflow-hidden rounded-2xl bg-muted">{s.image && <img src={s.image} alt={s.caption} className="h-full w-full object-cover" />}</div>)}</div></div></MoreWrap>
  )
}`, 9),
  gl('GalleryMosaicFive', 'five tiles of different sizes', 'Five tiles of different shapes fitted together into one block, with a line over the largest.', `<GalleryMosaicFive title="A look inside" caption="Eleven days, start to finish" shots={${SHOTS}} />`, String.raw`
export function GalleryMosaicFive({ title = 'A look inside', caption, shots = [] }: { title?: string; caption?: string; shots?: GlShot[] }) {
  const tile = (i: number, c: string) => <div className={cn('relative overflow-hidden rounded-2xl bg-muted', c)}>{shots[i]?.image && <img src={shots[i].image} alt={shots[i].caption} className="h-full w-full object-cover" />}{i === 0 && caption && <p className="absolute inset-x-0 bottom-0 bg-foreground/70 p-4 text-sm text-background">{caption}</p>}</div>
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid h-[28rem] grid-cols-4 grid-rows-2 gap-3 md:h-[34rem]">{tile(0, 'col-span-2 row-span-2')}{tile(1, '')}{tile(2, 'row-span-2')}{tile(3, '')}{tile(4, 'col-span-2')}</div></MoreWrap>
  )
}`, 8),
]

const nl = mk('Newsletter and sign-up', 'Sign-up')
export const NEWSLETTER: Piece[] = [
  nl('SignupInlineBar', 'one line: email and button', 'A single row with an email box and a button, with a short line of what they will get.', `<SignupInlineBar title="One useful email a month" />`, String.raw`
export function SignupInlineBar({ title = 'One useful email a month', hint = 'No spam. Leave any time.', cta = 'Join', onJoin }: { title?: string; hint?: string; cta?: string; onJoin?: (e: string) => void }) {
  const [e, setE] = useState(''); const [done, setDone] = useState(false)
  return (
    <MoreWrap className="py-10 md:py-14"><form onSubmit={ev => { ev.preventDefault(); if (/.+@.+\..+/.test(e)) { setDone(true); onJoin?.(e) } }} className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between"><div><p className="font-display text-2xl text-foreground">{title}</p><p className="text-sm text-muted-foreground">{hint}</p></div>{done ? <p role="status" className="flex items-center gap-2 text-foreground"><IcCheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />You are on the list.</p> : <div className="flex gap-2 md:w-[26rem]"><input type="email" required value={e} onChange={x => setE(x.target.value)} placeholder="Your email" aria-label="Your email" className="${FIELD}" /><button type="submit" className="${BTN} shrink-0">{cta}</button></div>}</form></MoreWrap>
  )
}`, 6),
  nl('SignupSplitCard', 'what you get, then the form', 'A card with three reasons to join on the left and the form on the right.', `<SignupSplitCard title="Tips from the workshop" points={['A repair tip each month', 'First look at offers', 'Never anything you did not ask for']} />`, String.raw`
export function SignupSplitCard({ title = 'Tips from the workshop', points = [], cta = 'Send me the tips', onJoin }: { title?: string; points?: string[]; cta?: string; onJoin?: (v: { name: string; email: string }) => void }) {
  const [n, setN] = useState(''); const [e, setE] = useState(''); const [done, setDone] = useState(false)
  return (
    <MoreWrap><div className="grid gap-8 rounded-2xl border border-border bg-card p-8 md:grid-cols-2 md:p-12"><div><h2 className="font-display text-3xl text-foreground md:text-4xl">{title}</h2><ul className="mt-6 space-y-3">{points.map(p => <li key={p} className="flex gap-3 text-base text-foreground"><IcCheck className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{p}</li>)}</ul></div>{done ? <p role="status" className="self-center text-lg text-foreground">Thank you. Check your inbox to confirm.</p> : <form onSubmit={ev => { ev.preventDefault(); setDone(true); onJoin?.({ name: n, email: e }) }} className="space-y-3 self-center"><input value={n} onChange={x => setN(x.target.value)} placeholder="Your name" aria-label="Your name" className="${FIELD}" /><input type="email" required value={e} onChange={x => setE(x.target.value)} placeholder="Your email" aria-label="Your email" className="${FIELD}" /><button type="submit" className="${BTN} w-full">{cta}</button></form>}</div></MoreWrap>
  )
}`, 8),
  nl('SignupPopCard', 'a small card that asks once', 'A small card in a corner that asks for an email once, with a close button that remembers.', `<SignupPopCard title="Get 10% off your first service" />`, String.raw`
export function SignupPopCard({ title = 'Get 10% off your first service', text = 'Join our list and we will send a code.', cta = 'Send my code' }: { title?: string; text?: string; cta?: string }) {
  const [shown, setShown] = useState(true); const [e, setE] = useState(''); const [done, setDone] = useState(false)
  if (!shown) return <button type="button" onClick={() => setShown(true)} className="text-sm text-muted-foreground underline underline-offset-4 FOCUS">Show the card again</button>
  return (
    <div role="dialog" aria-label={title} className="relative w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-lg"><button type="button" aria-label="Close" onClick={() => setShown(false)} className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted FOCUS"><IcX className="h-4 w-4" aria-hidden="true" /></button><IcGift className="h-7 w-7 text-primary" aria-hidden="true" /><h3 className="mt-3 font-display text-2xl text-foreground">{title}</h3><p className="mt-1 text-sm text-muted-foreground">{text}</p>{done ? <p role="status" className="mt-4 text-sm text-foreground">Sent. Check your email.</p> : <form onSubmit={ev => { ev.preventDefault(); setDone(true) }} className="mt-4 space-y-2"><input type="email" required value={e} onChange={x => setE(x.target.value)} placeholder="Your email" aria-label="Your email" className="${FIELD}" /><button type="submit" className="${BTN} w-full">{cta}</button></form>}</div>
  )
}`, 6, ['website']),
  nl('SignupTopicsChoice', 'choose what to hear about', 'An email box with topic tick boxes, so people only get what they chose.', `<SignupTopicsChoice title="Choose what you want to hear about" topics={['Repair tips', 'Offers', 'Events and rides', 'New stock']} />`, String.raw`
export function SignupTopicsChoice({ title = 'Choose what you want to hear about', topics = [], onJoin }: { title?: string; topics?: string[]; onJoin?: (e: string, t: string[]) => void }) {
  const [on, setOn] = useState<string[]>([]); const [e, setE] = useState(''); const [done, setDone] = useState(false)
  return (
    <MoreWrap><form onSubmit={ev => { ev.preventDefault(); setDone(true); onJoin?.(e, on) }} className="mx-auto max-w-xl"><h2 className="font-display text-3xl text-foreground md:text-4xl">{title}</h2><fieldset className="mt-6 grid gap-2 sm:grid-cols-2"><legend className="sr-only">Topics</legend>{topics.map(t => <label key={t} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors', on.includes(t) ? 'border-primary bg-primary/5' : 'border-border hover:border-foreground/50')}><input type="checkbox" checked={on.includes(t)} onChange={() => setOn(a => a.includes(t) ? a.filter(x => x !== t) : [...a, t])} className="h-4 w-4 accent-primary" />{t}</label>)}</fieldset>{done ? <p role="status" className="mt-6 text-base text-foreground">Done. You will hear about {on.length ? on.join(', ').toLowerCase() : 'our news'}.</p> : <div className="mt-4 flex gap-2"><input type="email" required value={e} onChange={x => setE(x.target.value)} placeholder="Your email" aria-label="Your email" className="${FIELD}" /><button type="submit" className="${BTN} shrink-0">Sign me up</button></div>}</form></MoreWrap>
  )
}`, 8),
  nl('SignupWhatsApp', 'updates on WhatsApp', 'A number box and a button for people who would rather get updates on WhatsApp than by email.', `<SignupWhatsApp title="Get updates on WhatsApp" text="Offers and reminders. One message a week at most." />`, String.raw`
export function SignupWhatsApp({ title = 'Get updates on WhatsApp', text, cta = 'Send me updates', onJoin }: { title?: string; text?: string; cta?: string; onJoin?: (n: string) => void }) {
  const [n, setN] = useState(''); const [done, setDone] = useState(false)
  const ok = n.replace(/\D/g, '').length === 10
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto flex max-w-xl flex-col items-center rounded-2xl bg-muted p-8 text-center md:p-12"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><IcMessageSquare className="h-6 w-6" aria-hidden="true" /></span><h2 className="mt-4 font-display text-3xl text-foreground">{title}</h2>{text && <p className="mt-2 text-base text-muted-foreground">{text}</p>}{done ? <p role="status" className="mt-6 text-base text-foreground">You are in. We will message you soon.</p> : <form onSubmit={ev => { ev.preventDefault(); if (ok) { setDone(true); onJoin?.(n) } }} className="mt-6 flex w-full gap-2"><span className="flex h-11 items-center rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground">+91</span><input inputMode="tel" value={n} onChange={x => setN(x.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="98765 43210" aria-label="WhatsApp number" className="${FIELD}" /><button type="submit" disabled={!ok} className="${BTN} shrink-0 disabled:opacity-50">{cta}</button></form>}</div></MoreWrap>
  )
}`, 7, ['website']),
  nl('SignupDarkBand', 'a dark band above the footer', 'A full-width dark band with a big line and the email form, meant to sit right above the footer.', `<SignupDarkBand title="Stay in the loop" text="New stock, rides and tips. Once a month." />`, String.raw`
export function SignupDarkBand({ title = 'Stay in the loop', text, cta = 'Subscribe', onJoin }: { title?: string; text?: string; cta?: string; onJoin?: (e: string) => void }) {
  const [e, setE] = useState(''); const [done, setDone] = useState(false)
  return (
    <div className="bg-foreground text-background"><div className="mx-auto grid max-w-[1200px] gap-8 px-5 py-14 sm:px-8 md:grid-cols-2 md:items-center md:py-20"><div><h2 className="font-display text-4xl md:text-6xl">{title}</h2>{text && <p className="mt-3 text-base opacity-80">{text}</p>}</div>{done ? <p role="status" className="text-lg">Thank you. You are subscribed.</p> : <form onSubmit={ev => { ev.preventDefault(); setDone(true); onJoin?.(e) }} className="flex flex-col gap-3 sm:flex-row"><input type="email" required value={e} onChange={x => setE(x.target.value)} placeholder="Your email" aria-label="Your email" className="h-12 flex-1 rounded-lg border border-background/30 bg-transparent px-4 text-base text-background placeholder:text-background/60 focus:border-background focus:outline-none" /><button type="submit" className="h-12 rounded-lg bg-background px-6 text-sm font-medium text-foreground transition-opacity hover:opacity-90 FOCUS">{cta}</button></form>}</div></div>
  )
}`, 7),
  nl('SignupThankYou', 'what happens after you join', 'The screen after signing up: a thank you, what to expect and when, and a link to read meanwhile.', `<SignupThankYou title="You are on the list" expect={['A confirmation email in a minute', 'Our first note next Monday', 'Never more than one a month']} readMore="Read our latest article" />`, String.raw`
export function SignupThankYou({ title = 'You are on the list', expect = [], readMore, href = '#blog' }: { title?: string; expect?: string[]; readMore?: string; href?: string }) {
  return (
    <MoreWrap><div className="mx-auto max-w-lg text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground"><IcCheck className="h-7 w-7" aria-hidden="true" /></span><h2 className="mt-5 font-display text-4xl text-foreground">{title}</h2><p className="mt-6 text-sm text-muted-foreground">What happens next</p><ol className="mt-3 space-y-2 text-left">{expect.map((x, i) => <li key={x} className="flex gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground"><span className="font-mono text-xs text-muted-foreground">{i + 1}</span>{x}</li>)}</ol>{readMore && <a href={href} className="mt-6 inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4 FOCUS">{readMore}<IcArrowRight className="h-4 w-4" aria-hidden="true" /></a>}</div></MoreWrap>
  )
}`, 6),
  nl('SignupWaitlistCount', 'join the waiting list, see how many', 'A waiting-list box that shows how many are ahead and tells you your place once you join.', `<SignupWaitlistCount title="Join the waiting list" count={1240} />`, String.raw`
export function SignupWaitlistCount({ title = 'Join the waiting list', text = 'We open in small groups so that every customer gets proper care.', count = 1240, onJoin }: { title?: string; text?: string; count?: number; onJoin?: (e: string) => void }) {
  const [e, setE] = useState(''); const [place, setPlace] = useState<number | null>(null)
  return (
    <MoreWrap><div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-8 text-center md:p-12"><p className="font-display text-6xl tabular-nums text-foreground">{count.toLocaleString()}</p><p className="text-sm text-muted-foreground">people are already waiting</p><h2 className="mt-6 font-display text-3xl text-foreground">{title}</h2><p className="mt-2 text-base text-muted-foreground">{text}</p>{place ? <p role="status" className="mt-6 text-lg text-foreground">You are number <strong className="font-display text-2xl tabular-nums">{place.toLocaleString()}</strong>. We will email you.</p> : <form onSubmit={ev => { ev.preventDefault(); setPlace(count + 1); onJoin?.(e) }} className="mt-6 flex gap-2"><input type="email" required value={e} onChange={x => setE(x.target.value)} placeholder="Your email" aria-label="Your email" className="${FIELD}" /><button type="submit" className="${BTN} shrink-0">Join</button></form>}</div></MoreWrap>
  )
}`, 7),
]
