import { piece, MARKETING, type Piece, type WebKind } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const Q = `[{ quote: 'They finished a day early and cleaned up better than they found it.', name: 'Anita Deshmukh', role: 'Home owner, Pune', rating: 5, result: 'Done in 9 days' }, { quote: 'Clear price at the start, and not one surprise at the end.', name: 'Rahul Mehta', role: 'Cafe owner', rating: 5, result: 'Saved Rs 40,000' }, { quote: 'I stopped chasing people for payments. It just happens now.', name: 'Farah Khan', role: 'Tuition teacher', rating: 4, result: '6 hours a week back' }, { quote: 'Our regulars noticed the difference the first Monday.', name: 'Vikram Rao', role: 'Gym owner', rating: 5, result: '31 new members' }]`
const t = (id: string, label: string, blurb: string, usage: string, source: string, credits = 8, kinds: WebKind[] = MARKETING): Piece =>
  piece({ id, label: 'Testimonial: ' + label, category: 'Testimonials', kinds, credits, blurb, usage }, source.split('FOCUS').join(FOCUS))
const TYPE = String.raw`type TmQuote = { quote: string; name: string; role?: string; image?: string; rating?: number; result?: string }`

export const TESTIMONIALS: Piece[] = [
  t('TestimonialBigQuote', 'one big quote, arrows', 'One quote set very large, with arrows to move to the next person.', `<TestimonialBigQuote items={${Q}} />`, TYPE + String.raw`
export function TestimonialBigQuote({ items = [] }: { items?: TmQuote[] }) {
  const [i, setI] = useState(0)
  const cur = items[i]
  if (!cur) return null
  const go = (d: number) => setI((i + d + items.length) % items.length)
  return (
    <MoreWrap className="text-center">
      <IcQuote className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
      <blockquote aria-live="polite" className="mx-auto mt-8 max-w-4xl font-display text-[clamp(1.75rem,4.2vw,3.5rem)] leading-[1.12] tracking-tight text-foreground">{cur.quote}</blockquote>
      <p className="mt-8 text-base text-foreground">{cur.name}<span className="text-muted-foreground">{cur.role ? ', ' + cur.role : ''}</span></p>
      <div className="mt-8 flex items-center justify-center gap-3">
        <button type="button" aria-label="Previous" onClick={() => go(-1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted FOCUS"><IcArrowLeft className="h-4 w-4" aria-hidden="true" /></button>
        <span className="text-sm tabular-nums text-muted-foreground">{i + 1} / {items.length}</span>
        <button type="button" aria-label="Next" onClick={() => go(1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted FOCUS"><IcArrowRight className="h-4 w-4" aria-hidden="true" /></button>
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialScoreAndList', 'score beside the reviews', 'A big average score on the left and a stack of short reviews on the right.', `<TestimonialScoreAndList title="People like working with us" score={4.9} count={312} items={${Q}} />`, String.raw`
export function TestimonialScoreAndList({ title = 'People like working with us', score = 4.9, count = 312, items = [] }: { title?: string; score?: number; count?: number; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <div className="grid gap-12 md:grid-cols-12">
        <div className="md:col-span-4">
          <h2 className="font-display text-3xl leading-tight text-foreground md:text-4xl">{title}</h2>
          <p className="mt-8 font-display text-7xl tabular-nums text-foreground">{score.toFixed(1)}</p>
          <div className="mt-2 flex gap-1" aria-label={score + ' out of 5'}>{[0, 1, 2, 3, 4].map(n => <IcStar key={n} className={cn('h-5 w-5', n < Math.round(score) ? 'fill-primary text-primary' : 'text-border')} aria-hidden="true" />)}</div>
          <p className="mt-2 text-sm text-muted-foreground">from {count.toLocaleString()} reviews</p>
        </div>
        <ul className="space-y-4 md:col-span-8">
          {items.slice(0, 4).map(it => (
            <li key={it.name} className="rounded-2xl border border-border bg-card p-6">
              <p className="text-base leading-relaxed text-foreground">{it.quote}</p>
              <p className="mt-4 text-sm text-muted-foreground">{it.name}{it.role ? ', ' + it.role : ''}</p>
            </li>
          ))}
        </ul>
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialPullColumns', 'three short pull quotes', 'Three short quotes in columns split by thin rules, each with a small name.', `<TestimonialPullColumns title="In their words" items={${Q}} />`, String.raw`
export function TestimonialPullColumns({ title = 'In their words', items = [] }: { title?: string; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-12 grid border-t border-foreground md:grid-cols-3 md:divide-x md:divide-border">
        {items.slice(0, 3).map(it => (
          <figure key={it.name} className="flex flex-col justify-between gap-10 py-8 md:px-8 md:first:pl-0 md:last:pr-0">
            <blockquote className="font-display text-2xl leading-snug tracking-tight text-foreground">&ldquo;{it.quote}&rdquo;</blockquote>
            <figcaption className="text-sm text-muted-foreground"><span className="block text-foreground">{it.name}</span>{it.role}</figcaption>
          </figure>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialChatBubbles', 'messages as chat bubbles', 'Customer words shown as messages in a chat, the way many people really send them.', `<TestimonialChatBubbles title="What customers message us" items={${Q}} />`, String.raw`
export function TestimonialChatBubbles({ title = 'What customers message us', items = [] }: { title?: string; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} center />
      <div className="mx-auto mt-12 max-w-xl space-y-4 rounded-2xl border border-border bg-muted/50 p-5 md:p-8">
        {items.slice(0, 4).map((it, i) => (
          <div key={it.name} className={cn('flex', i % 2 ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed', i % 2 ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-card text-foreground shadow-sm')}>
              <p>{it.quote}</p>
              <p className={cn('mt-1.5 text-xs', i % 2 ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{it.name}</p>
            </div>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialReviewGrid', 'verified review cards', 'Six review cards with stars, a short body, a name, and a note that it was a real purchase.', `<TestimonialReviewGrid title="Reviews" items={${Q}} />`, String.raw`
export function TestimonialReviewGrid({ title = 'Reviews', items = [], note = 'Verified customer' }: { title?: string; items?: TmQuote[]; note?: string }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(it => (
          <article key={it.name} className="flex flex-col rounded-2xl border border-border bg-card p-6">
            <div className="flex gap-0.5" aria-label={(it.rating ?? 5) + ' out of 5'}>{[0, 1, 2, 3, 4].map(n => <IcStar key={n} className={cn('h-4 w-4', n < (it.rating ?? 5) ? 'fill-primary text-primary' : 'text-border')} aria-hidden="true" />)}</div>
            <p className="mt-4 flex-1 text-base leading-relaxed text-foreground">{it.quote}</p>
            <div className="mt-6 flex items-center gap-3 border-t border-border pt-4"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(it.name)}</span><div className="text-sm"><p className="text-foreground">{it.name}</p><p className="flex items-center gap-1 text-xs text-muted-foreground"><IcCheckCircle2 className="h-3 w-3 text-primary" aria-hidden="true" />{note}</p></div></div>
          </article>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialWithResult', 'quote with its result', 'Each quote paired with one hard result, set big on the left.', `<TestimonialWithResult title="What changed" items={${Q}} />`, String.raw`
export function TestimonialWithResult({ title = 'What changed', items = [] }: { title?: string; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <ul className="mt-10 divide-y divide-border border-y border-border">
        {items.slice(0, 3).map(it => (
          <li key={it.name} className="grid gap-4 py-8 md:grid-cols-12 md:items-center md:gap-10">
            <p className="font-display text-3xl tracking-tight text-primary md:col-span-4 md:text-4xl">{it.result}</p>
            <p className="text-lg leading-relaxed text-foreground md:col-span-6">{it.quote}</p>
            <p className="text-sm text-muted-foreground md:col-span-2"><span className="block text-foreground">{it.name}</span>{it.role}</p>
          </li>
        ))}
      </ul>
    </MoreWrap>
  )
}`),
  t('TestimonialDriftRows', 'two rows drifting', 'Two rows of short quotes sliding in opposite directions, pausing when you point at them.', `<TestimonialDriftRows title="Kind words" items={${Q}} />`, String.raw`
export function TestimonialDriftRows({ title = 'Kind words', items = [] }: { title?: string; items?: TmQuote[] }) {
  const calm = useReducedMotion()
  const row = (list: TmQuote[], dir: 1 | -1) => (
    <div className="group flex overflow-hidden">
      <motion.ul className="flex shrink-0 gap-4 pr-4 group-hover:[animation-play-state:paused]" animate={calm ? undefined : { x: dir === 1 ? ['0%', '-50%'] : ['-50%', '0%'] }} transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}>
        {[...list, ...list].map((it, k) => <li key={k} className="w-80 shrink-0 rounded-2xl border border-border bg-card p-5 text-sm text-foreground"><p>{it.quote}</p><p className="mt-3 text-xs text-muted-foreground">{it.name}</p></li>)}
      </motion.ul>
    </div>
  )
  return (
    <MoreWrap className="overflow-hidden">
      <MoreHead title={title} center />
      <div className="mt-12 space-y-4">{row(items, 1)}{row([...items].reverse(), -1)}</div>
    </MoreWrap>
  )
}`),
  t('TestimonialPeopleTabs', 'pick a person', 'Names down the left; pick one and their picture, quote and result appear on the right.', `<TestimonialPeopleTabs title="Real stories" items={${Q}} />`, String.raw`
export function TestimonialPeopleTabs({ title = 'Real stories', items = [] }: { title?: string; items?: TmQuote[] }) {
  const [on, setOn] = useState(0)
  const cur = items[on]
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-10 grid gap-8 md:grid-cols-12">
        <div role="tablist" aria-label={title} className="flex gap-2 overflow-x-auto md:col-span-4 md:flex-col">
          {items.map((it, i) => (
            <button key={it.name} type="button" role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={cn('flex shrink-0 items-center gap-3 rounded-xl border p-3 text-left transition-colors FOCUS', i === on ? 'border-foreground bg-card' : 'border-transparent hover:bg-muted')}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(it.name)}</span>
              <span className="text-sm"><span className="block text-foreground">{it.name}</span><span className="block text-muted-foreground">{it.role}</span></span>
            </button>
          ))}
        </div>
        {cur && <div role="tabpanel" className="rounded-2xl border border-border bg-card p-8 md:col-span-8 md:p-12"><p className="font-display text-3xl leading-snug tracking-tight text-foreground md:text-4xl">{cur.quote}</p>{cur.result && <p className="mt-8 inline-flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary"><IcTrendingUp className="h-4 w-4" aria-hidden="true" />{cur.result}</p>}</div>}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialCaseCards', 'three case stories', 'Three cards each with a picture, the result as the headline and a link to read more.', `<TestimonialCaseCards title="Stories from our customers" items={${Q}} />`, String.raw`
export function TestimonialCaseCards({ title = 'Stories from our customers', items = [] }: { title?: string; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {items.slice(0, 3).map(it => (
          <a key={it.name} href="#stories" className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-foreground FOCUS">
            <div className="aspect-[4/3] bg-muted">{it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}</div>
            <div className="flex flex-1 flex-col p-6">
              <p className="font-display text-2xl leading-snug text-foreground">{it.result ?? it.quote}</p>
              <p className="mt-3 flex-1 text-sm text-muted-foreground">{it.name}{it.role ? ', ' + it.role : ''}</p>
              <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-foreground">Read the story<IcArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
            </div>
          </a>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialRatingBars', 'rating with a bar for each star', 'The average, a bar for how many gave five, four and so on, and two reviews.', `<TestimonialRatingBars title="How people rate us" score={4.7} bars={[{ stars: 5, share: 0.78 }, { stars: 4, share: 0.16 }, { stars: 3, share: 0.04 }, { stars: 2, share: 0.01 }, { stars: 1, share: 0.01 }]} items={${Q}} />`, String.raw`
export function TestimonialRatingBars({ title = 'How people rate us', score = 4.7, bars = [], items = [] }: { title?: string; score?: number; bars?: { stars: number; share: number }[]; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-10 grid gap-10 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="font-display text-6xl tabular-nums text-foreground">{score.toFixed(1)}<span className="text-2xl text-muted-foreground"> / 5</span></p>
          <ul className="mt-6 space-y-2">{bars.map(b => <li key={b.stars} className="flex items-center gap-3 text-sm"><span className="w-10 tabular-nums text-muted-foreground">{b.stars} star</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: Math.round(b.share * 100) + '%' }} /></span><span className="w-10 text-right tabular-nums text-muted-foreground">{Math.round(b.share * 100)}%</span></li>)}</ul>
        </div>
        <ul className="space-y-5 md:col-span-7">{items.slice(0, 2).map(it => <li key={it.name} className="border-b border-border pb-5"><p className="text-base leading-relaxed text-foreground">{it.quote}</p><p className="mt-2 text-sm text-muted-foreground">{it.name}</p></li>)}</ul>
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialVideoThumbs', 'video stories', 'Tall thumbnails with a play button and a name; pressing opens the video.', `<TestimonialVideoThumbs title="Hear it from them" items={[{ image: 'sample-0', quote: '', name: 'Anita Deshmukh', role: 'Home owner', video: '#' }, { image: 'sample-1', quote: '', name: 'Rahul Mehta', role: 'Cafe owner', video: '#' }, { image: 'sample-2', quote: '', name: 'Farah Khan', role: 'Teacher', video: '#' }]} />`, String.raw`
export function TestimonialVideoThumbs({ title = 'Hear it from them', items = [] }: { title?: string; items?: { name: string; role?: string; image?: string; video?: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3">
        {items.map(it => (
          <a key={it.name} href={it.video ?? '#'} target="_blank" rel="noopener noreferrer" className="group relative flex aspect-[3/4] items-end overflow-hidden rounded-2xl bg-muted FOCUS">
            {it.image && <img src={it.image} alt="" className="absolute inset-0 h-full w-full object-cover" />}
            <span aria-hidden="true" className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-background text-foreground shadow-md transition-transform group-hover:scale-105"><IcPlay className="h-5 w-5 translate-x-0.5" /></span>
            <span className="relative w-full bg-background/90 p-4 text-sm"><span className="block font-medium text-foreground">{it.name}</span><span className="block text-muted-foreground">{it.role}</span></span>
          </a>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialStaggerWall', 'wall of different heights', 'Review cards of different heights in three columns, like a notice board.', `<TestimonialStaggerWall title="Wall of thanks" items={${Q}} />`, String.raw`
export function TestimonialStaggerWall({ title = 'Wall of thanks', items = [] }: { title?: string; items?: TmQuote[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} center />
      <div className="mt-12 gap-4 [column-fill:_balance] sm:columns-2 lg:columns-3">
        {[...items, ...items].map((it, k) => (
          <figure key={k} className="mb-4 break-inside-avoid rounded-2xl border border-border bg-card p-6">
            <blockquote className={cn('text-foreground', k % 3 === 0 ? 'font-display text-2xl leading-snug' : 'text-base leading-relaxed')}>{it.quote}</blockquote>
            <figcaption className="mt-4 text-sm text-muted-foreground">{it.name}</figcaption>
          </figure>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  t('TestimonialLineRotator', 'one line that changes', 'A slim band with a single short quote that fades to the next every few seconds.', `<TestimonialLineRotator items={${Q}} />`, String.raw`
export function TestimonialLineRotator({ items = [], every = 5000 }: { items?: TmQuote[]; every?: number }) {
  const [i, setI] = useState(0)
  useEffect(() => { if (items.length < 2) return; const t = setInterval(() => setI(n => (n + 1) % items.length), every); return () => clearInterval(t) }, [items.length, every])
  const cur = items[i]
  return (
    <div className="border-y border-border bg-muted/40">
      <div className="mx-auto flex max-w-[1200px] items-center justify-center gap-4 px-5 py-5 text-center">
        <IcQuote className="hidden h-5 w-5 shrink-0 text-primary sm:block" aria-hidden="true" />
        <AnimatePresence mode="wait">{cur && <motion.p key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }} aria-live="polite" className="text-base text-foreground">{cur.quote} <span className="text-muted-foreground">{cur.name}</span></motion.p>}</AnimatePresence>
      </div>
    </div>
  )
}`, 5),
  t('TestimonialLogoBigStat', 'company, quote and one number', 'A company name, a long quote and the single number that mattered, for business customers.', `<TestimonialLogoBigStat company="Kapoor Logistics" quote="We moved dispatch off spreadsheets in a weekend and have not looked back." name="Neha Kapoor" role="Operations head" stat="38%" statNote="fewer late deliveries" />`, String.raw`
export function TestimonialLogoBigStat({ company = 'Kapoor Logistics', quote, name, role, stat = '38%', statNote = 'fewer late deliveries' }: { company?: string; quote?: string; name?: string; role?: string; stat?: string; statNote?: string }) {
  return (
    <MoreWrap>
      <div className="grid gap-10 rounded-2xl border border-border bg-card p-8 md:grid-cols-12 md:p-14">
        <div className="md:col-span-8">
          <p className="inline-flex items-center gap-2 text-lg font-medium text-foreground"><IcBuilding2 className="h-5 w-5" aria-hidden="true" />{company}</p>
          <blockquote className="mt-6 font-display text-2xl leading-snug tracking-tight text-foreground md:text-4xl">{quote}</blockquote>
          <p className="mt-8 text-sm text-muted-foreground"><span className="text-foreground">{name}</span>{role ? ', ' + role : ''}</p>
        </div>
        <div className="flex flex-col justify-center border-t border-border pt-8 md:col-span-4 md:border-l md:border-t-0 md:pl-10 md:pt-0">
          <p className="font-display text-7xl tabular-nums text-primary">{stat}</p>
          <p className="mt-2 text-base text-muted-foreground">{statNote}</p>
        </div>
      </div>
    </MoreWrap>
  )
}`),
]
