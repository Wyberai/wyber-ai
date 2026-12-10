import { piece, MARKETING, type Piece, type PieceCategory, type WebKind } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 8, kinds: WebKind[] = MARKETING): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds, credits, blurb, usage }, source.split('FOCUS').join(FOCUS))

const STATS = `[{ value: '9,000+', label: 'Bicycles repaired' }, { value: '12', label: 'Years in the same lane' }, { value: '4.9', label: 'Average rating' }, { value: '98%', label: 'Ready on the day promised' }]`
const n = mk('Numbers and results', 'Numbers')
export const NUMBERS: Piece[] = [
  n('NumbersRuledRow', 'four figures between rules', 'Four large figures in one row, split by thin vertical rules.', `<NumbersRuledRow stats={${STATS}} />`, String.raw`
export function NumbersRuledRow({ stats = [] }: { stats?: { value: string; label: string }[] }) {
  return (
    <MoreWrap>
      <dl className="grid grid-cols-2 border-y border-foreground md:grid-cols-4 md:divide-x md:divide-border">
        {stats.map(s => <div key={s.label} className="px-4 py-10 md:px-8"><dd className="font-display text-5xl tracking-tight tabular-nums text-foreground md:text-6xl">{s.value}</dd><dt className="mt-3 text-sm text-muted-foreground">{s.label}</dt></div>)}
      </dl>
    </MoreWrap>
  )
}`, 6),
  n('NumbersShareBars', 'share of the whole, as bars', 'Each fact as a percentage with a bar that fills to it when it scrolls into view.', `<NumbersShareBars title="How we do" rows={[{ label: 'Ready on the day promised', value: 98 }, { label: 'Customers who come back', value: 87 }, { label: 'Fixed without a second visit', value: 94 }]} />`, String.raw`
export function NumbersShareBars({ title = 'How we do', description, rows = [] }: { title?: string; description?: string; rows?: { label: string; value: number }[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, margin: '-60px' })
  return (
    <MoreWrap>
      <div className="grid gap-10 md:grid-cols-12">
        <MoreHead title={title} description={description} className="md:col-span-5" />
        <div ref={ref} className="space-y-7 md:col-span-7">
          {rows.map((r, i) => (
            <div key={r.label}>
              <div className="mb-2 flex items-baseline justify-between text-sm"><span className="text-foreground">{r.label}</span><span className="font-display text-2xl tabular-nums text-foreground">{r.value}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-out" style={{ width: seen ? r.value + '%' : '0%', transitionDelay: i * 120 + 'ms' }} /></div>
            </div>
          ))}
        </div>
      </div>
    </MoreWrap>
  )
}`),
  n('NumbersBeforeAfter', 'before and after, side by side', 'Each measure shown as how it was and how it is now, with an arrow between.', `<NumbersBeforeAfter title="What changed" rows={[{ label: 'Time to book a table', before: '12 min', after: '40 sec' }, { label: 'Missed calls a week', before: '25', after: '3' }, { label: 'Payment chasing', before: '5 hrs', after: '0' }]} />`, String.raw`
export function NumbersBeforeAfter({ title = 'What changed', description, rows = [] }: { title?: string; description?: string; rows?: { label: string; before: string; after: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <ul className="mx-auto mt-12 max-w-3xl divide-y divide-border border-y border-border">
        {rows.map(r => (
          <li key={r.label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-7 md:grid-cols-[1.2fr_1fr_auto_1fr]">
            <span className="col-span-3 text-sm text-muted-foreground md:col-span-1">{r.label}</span>
            <span className="font-display text-3xl tabular-nums text-muted-foreground line-through decoration-1">{r.before}</span>
            <IcArrowRight className="h-5 w-5 text-primary" aria-label="became" />
            <span className="font-display text-4xl tabular-nums text-foreground">{r.after}</span>
          </li>
        ))}
      </ul>
    </MoreWrap>
  )
}`),
  n('NumbersInSentence', 'figures inside a sentence', 'One big sentence with the numbers picked out, so the facts read as a story.', `<NumbersInSentence parts={['We have repaired ', { n: '9,000' }, ' bicycles for ', { n: '4,200' }, ' families across ', { n: '12' }, ' neighbourhoods, and most of them come back every season.']} />`, String.raw`
export function NumbersInSentence({ parts = [] }: { parts?: (string | { n: string })[] }) {
  return (
    <MoreWrap>
      <p className="mx-auto max-w-5xl font-display text-[clamp(1.9rem,4.6vw,4rem)] leading-[1.15] tracking-tight text-muted-foreground">
        {parts.map((p, i) => typeof p === 'string' ? <span key={i}>{p}</span> : <span key={i} className="whitespace-nowrap border-b-2 border-primary text-foreground">{p.n}</span>)}
      </p>
    </MoreWrap>
  )
}`),
  n('NumbersRingGauges', 'round gauges', 'Three circular gauges that draw themselves to a percentage.', `<NumbersRingGauges title="Our promise, measured" gauges={[{ label: 'On time', value: 98 }, { label: 'Happy customers', value: 96 }, { label: 'Repeat visits', value: 87 }]} />`, String.raw`
export function NumbersRingGauges({ title = 'Our promise, measured', description, gauges = [] }: { title?: string; description?: string; gauges?: { label: string; value: number }[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true })
  const r = 52, c = 2 * Math.PI * r
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <div ref={ref} className="mt-12 grid gap-10 sm:grid-cols-3">
        {gauges.map(g => (
          <div key={g.label} className="flex flex-col items-center text-center">
            <div className="relative h-36 w-36">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true"><circle cx="60" cy="60" r={r} fill="none" strokeWidth="8" className="stroke-muted" /><circle cx="60" cy="60" r={r} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-out" strokeDasharray={c} strokeDashoffset={seen ? c * (1 - g.value / 100) : c} /></svg>
              <span className="absolute inset-0 flex items-center justify-center font-display text-3xl tabular-nums text-foreground">{g.value}%</span>
            </div>
            <p className="mt-4 text-base text-foreground">{g.label}</p>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  n('NumbersLeaderboard', 'ranked list with bars', 'A ranked list, longest bar first, for what is booked or bought most.', `<NumbersLeaderboard title="What people book most" unit="bookings" rows={[{ label: 'Full service', value: 412 }, { label: 'Puncture repair', value: 336 }, { label: 'Gear tuning', value: 198 }, { label: 'Custom build', value: 61 }]} />`, String.raw`
export function NumbersLeaderboard({ title = 'What people book most', description, unit = 'bookings', rows = [] }: { title?: string; description?: string; unit?: string; rows?: { label: string; value: number }[] }) {
  const top = Math.max(1, ...rows.map(r => r.value))
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      <ol className="mt-10 space-y-4">
        {[...rows].sort((a, b) => b.value - a.value).map((r, i) => (
          <li key={r.label} className="grid grid-cols-[2rem_1fr_auto] items-center gap-4">
            <span className="font-display text-2xl tabular-nums text-muted-foreground">{i + 1}</span>
            <div><p className="text-base text-foreground">{r.label}</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground" style={{ width: (r.value / top) * 100 + '%' }} /></div></div>
            <span className="text-sm tabular-nums text-muted-foreground">{r.value.toLocaleString()} {unit}</span>
          </li>
        ))}
      </ol>
    </MoreWrap>
  )
}`),
  n('NumbersResultCards', 'three results with how long', 'Cards that lead with the result, then say what was done and how long it took.', `<NumbersResultCards title="Results" items={[{ result: '+31 members', did: 'New booking page and reminders', took: 'in 6 weeks' }, { result: '-60% no-shows', did: 'Text reminders the day before', took: 'in 2 weeks' }, { result: '2x online orders', did: 'A simple menu and UPI checkout', took: 'in 1 month' }]} />`, String.raw`
export function NumbersResultCards({ title = 'Results', description, items = [] }: { title?: string; description?: string; items?: { result: string; did: string; took: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {items.map(it => (
          <div key={it.result} className="flex flex-col rounded-2xl border border-border bg-card p-7">
            <p className="font-display text-4xl tracking-tight text-primary">{it.result}</p>
            <p className="mt-4 flex-1 text-base leading-relaxed text-foreground">{it.did}</p>
            <p className="mt-6 inline-flex items-center gap-2 border-t border-border pt-4 text-sm text-muted-foreground"><IcClock className="h-4 w-4" aria-hidden="true" />{it.took}</p>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`),
  n('NumbersTwoHuge', 'two very large figures', 'Two enormous figures split by a vertical rule, each with a line that explains it.', `<NumbersTwoHuge left={{ value: '9,000+', text: 'bicycles repaired since we opened' }} right={{ value: '98%', text: 'ready on the day we promised' }} />`, String.raw`
export function NumbersTwoHuge({ left, right }: { left: { value: string; text: string }; right: { value: string; text: string } }) {
  return (
    <MoreWrap>
      <div className="grid md:grid-cols-2 md:divide-x md:divide-border">
        {[left, right].map((s, i) => (
          <div key={i} className={cn('py-10', i === 0 ? 'md:pr-12' : 'border-t border-border md:border-t-0 md:pl-12')}>
            <p className="font-display text-[clamp(4rem,11vw,9rem)] leading-none tracking-tight tabular-nums text-foreground">{s.value}</p>
            <p className="mt-4 max-w-xs text-base text-muted-foreground">{s.text}</p>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`, 7),
  n('NumbersIconTiles', 'six small tiles with icons', 'Six small tiles, each an icon, a figure and a few words.', `<NumbersIconTiles tiles={[{ icon: 'users', value: '4,200', label: 'Families served' }, { icon: 'clock', value: '24 hrs', label: 'Longest repair' }, { icon: 'star', value: '4.9', label: 'Average rating' }, { icon: 'truck', value: '12 km', label: 'Free pickup radius' }, { icon: 'shield', value: '90 days', label: 'Work guaranteed' }, { icon: 'award', value: '12 yrs', label: 'In business' }]} />`, String.raw`
export function NumbersIconTiles({ tiles = [] }: { tiles?: { icon?: string; value: string; label: string }[] }) {
  const icons: Record<string, React.ComponentType<{ className?: string }>> = { users: IcUsers, clock: IcClock, star: IcStar, truck: IcTruck, shield: IcShield, award: IcAward, heart: IcHeart, zap: IcZap }
  return (
    <MoreWrap>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {tiles.map(t => { const I = icons[t.icon ?? 'star'] ?? IcStar; return (
          <div key={t.label} className="rounded-2xl border border-border bg-card p-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-foreground"><I className="h-5 w-5" /></span>
            <p className="mt-5 font-display text-3xl tabular-nums text-foreground">{t.value}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t.label}</p>
          </div>
        ) })}
      </div>
    </MoreWrap>
  )
}`, 7),
  n('NumbersGoalProgress', 'a goal and how far along', 'Raised so far, the target, a bar between them, how many gave and how many days are left.', `<NumbersGoalProgress title="Rebuild the library roof" raised={186000} goal={250000} backers={214} daysLeft={18} />`, String.raw`
export function NumbersGoalProgress({ title = 'Rebuild the library roof', raised = 186000, goal = 250000, backers = 214, daysLeft = 18, currency = 'Rs ' }: { title?: string; raised?: number; goal?: number; backers?: number; daysLeft?: number; currency?: string }) {
  const share = Math.min(100, Math.round((raised / Math.max(1, goal)) * 100))
  return (
    <MoreWrap>
      <div className="mx-auto max-w-3xl rounded-3xl border border-border bg-card p-8 md:p-12">
        <h2 className="font-display text-3xl text-foreground md:text-4xl">{title}</h2>
        <p className="mt-8 font-display text-5xl tabular-nums text-foreground">{currency}{raised.toLocaleString()}<span className="ml-3 text-lg text-muted-foreground">of {currency}{goal.toLocaleString()}</span></p>
        <div role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100} className="mt-5 h-3 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: share + '%' }} /></div>
        <dl className="mt-6 grid grid-cols-3 gap-4 text-sm"><div><dt className="text-muted-foreground">Funded</dt><dd className="mt-1 text-xl text-foreground">{share}%</dd></div><div><dt className="text-muted-foreground">Backers</dt><dd className="mt-1 text-xl text-foreground">{backers}</dd></div><div><dt className="text-muted-foreground">Days left</dt><dd className="mt-1 text-xl text-foreground">{daysLeft}</dd></div></dl>
      </div>
    </MoreWrap>
  )
}`, 8, ['website']),
  n('NumbersVersusBars', 'us against the usual', 'Two bars per line, ours short and theirs long, for time or cost saved.', `<NumbersVersusBars title="Faster than the usual way" ours="Us" theirs="The usual" rows={[{ label: 'To get a quote', ours: 1, theirs: 5, unit: 'days' }, { label: 'To finish the job', ours: 3, theirs: 14, unit: 'days' }]} />`, String.raw`
export function NumbersVersusBars({ title = 'Faster than the usual way', ours = 'Us', theirs = 'The usual', rows = [] }: { title?: string; ours?: string; theirs?: string; rows?: { label: string; ours: number; theirs: number; unit: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <div className="mt-10 space-y-10">
        {rows.map(r => { const top = Math.max(r.ours, r.theirs, 1); return (
          <div key={r.label}>
            <p className="mb-4 text-sm text-muted-foreground">{r.label}</p>
            {[{ who: ours, v: r.ours, main: true }, { who: theirs, v: r.theirs, main: false }].map(b => (
              <div key={b.who} className="mb-2 grid grid-cols-[6rem_1fr_5rem] items-center gap-4"><span className="text-sm text-foreground">{b.who}</span><div className="h-8 rounded-md bg-muted"><div className={cn('flex h-full items-center rounded-md px-3 text-xs', b.main ? 'bg-primary text-primary-foreground' : 'bg-foreground/80 text-background')} style={{ width: Math.max(8, (b.v / top) * 100) + '%' }} /></div><span className="text-sm tabular-nums text-foreground">{b.v} {r.unit}</span></div>
            ))}
          </div>
        ) })}
      </div>
    </MoreWrap>
  )
}`),
  n('NumbersCountOnScroll', 'figures that count up', 'Three figures that count up from zero when they come into view.', `<NumbersCountOnScroll items={[{ to: 9000, suffix: '+', label: 'Bicycles repaired' }, { to: 12, label: 'Years open' }, { to: 98, suffix: '%', label: 'On time' }]} />`, String.raw`
function NcsCounter({ to, suffix = '', run }: { to: number; suffix?: string; run: boolean }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!run) return
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (calm) { setV(to); return }
    let raf = 0; const t0 = performance.now()
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 1400); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [run, to])
  return <>{v.toLocaleString()}{suffix}</>
}
export function NumbersCountOnScroll({ items = [] }: { items?: { to: number; suffix?: string; label: string }[] }) {
  const ref = useRef<HTMLDListElement>(null)
  const seen = useInView(ref, { once: true })
  return (
    <MoreWrap>
      <dl ref={ref} className="grid gap-10 text-center sm:grid-cols-3">
        {items.map(it => <div key={it.label}><dd className="font-display text-6xl tabular-nums text-foreground md:text-7xl"><NcsCounter to={it.to} suffix={it.suffix} run={seen} /></dd><dt className="mt-3 text-base text-muted-foreground">{it.label}</dt></div>)}
      </dl>
    </MoreWrap>
  )
}`, 7),
]

const l = mk('Logos and trust', 'Trust')
const LOGOS = `['Reliance Retail', 'Tata Motors', 'Mahindra', 'Godrej', 'Wipro', 'Infosys', 'Zomato', 'Swiggy']`
export const LOGOS_TRUST: Piece[] = [
  l('TrustGreyWordmarks', 'grey names that colour on hover', 'A row of customer names set as text marks, grey until you point at one.', `<TrustGreyWordmarks label="Used by teams at" names={${LOGOS}} />`, String.raw`
export function TrustGreyWordmarks({ label = 'Used by teams at', names = [] }: { label?: string; names?: string[] }) {
  return (
    <MoreWrap className="py-12 md:py-16">
      <p className="text-center text-sm text-muted-foreground">{label}</p>
      <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
        {names.map((n, i) => <li key={n} className={cn('text-xl text-muted-foreground/70 transition-colors hover:text-foreground', i % 3 === 0 ? 'font-display' : i % 3 === 1 ? 'font-semibold tracking-tight' : 'font-mono text-lg')}>{n}</li>)}
      </ul>
    </MoreWrap>
  )
}`, 5),
  l('TrustBorderedGrid', 'logos in a ruled grid', 'Customer marks in a grid of equal boxes with thin lines between them.', `<TrustBorderedGrid names={${LOGOS}} />`, String.raw`
export function TrustBorderedGrid({ names = [], logos = [] }: { names?: string[]; logos?: { name: string; src?: string }[] }) {
  const list = logos.length ? logos : names.map(name => ({ name, src: undefined as string | undefined }))
  return (
    <MoreWrap className="py-12 md:py-16">
      <ul className="grid grid-cols-2 border-l border-t border-border md:grid-cols-4">
        {list.map(l => <li key={l.name} className="flex h-28 items-center justify-center border-b border-r border-border px-4 text-center text-base text-muted-foreground">{l.src ? <img src={l.src} alt={l.name} className="max-h-10 w-auto opacity-70" /> : l.name}</li>)}
      </ul>
    </MoreWrap>
  )
}`, 5),
  l('TrustCaptionRow', 'a sentence then the names', 'A short claim on the left and a row of customer names to the right of it.', `<TrustCaptionRow text="Trusted by more than 2,000 shops across Maharashtra" names={['Reliance Retail', 'Godrej', 'Mahindra', 'Wipro']} />`, String.raw`
export function TrustCaptionRow({ text = 'Trusted by more than 2,000 shops across Maharashtra', names = [] }: { text?: string; names?: string[] }) {
  return (
    <MoreWrap className="py-12 md:py-16">
      <div className="grid items-center gap-8 border-y border-border py-10 md:grid-cols-12">
        <p className="font-display text-2xl leading-snug text-foreground md:col-span-4">{text}</p>
        <ul className="flex flex-wrap items-center gap-x-10 gap-y-4 md:col-span-8 md:justify-end">{names.map(n => <li key={n} className="text-lg text-muted-foreground">{n}</li>)}</ul>
      </div>
    </MoreWrap>
  )
}`, 5),
  l('TrustAsSeenIn', 'press names with a line each', 'Where you were written about, each with the name set large and one line quoted.', `<TrustAsSeenIn title="In the press" items={[{ name: 'The Daily Pune', line: 'The repair shop that writes down every fix.' }, { name: 'City Weekly', line: 'Honest prices, rare in this trade.' }, { name: 'Maker Monthly', line: 'A model for small workshops.' }]} />`, String.raw`
export function TrustAsSeenIn({ title = 'In the press', items = [] }: { title?: string; items?: { name: string; line: string; href?: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} />
      <ul className="mt-10 divide-y divide-border border-y border-border">
        {items.map(it => (
          <li key={it.name}><a href={it.href ?? '#press'} className="group grid items-baseline gap-2 py-6 transition-colors hover:bg-muted/50 md:grid-cols-12 md:gap-8 md:px-2 FOCUS"><span className="font-display text-2xl text-foreground md:col-span-4">{it.name}</span><span className="text-base text-muted-foreground md:col-span-7">{it.line}</span><IcArrowUpRight className="hidden h-5 w-5 justify-self-end text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 md:col-span-1 md:block" aria-hidden="true" /></a></li>
        ))}
      </ul>
    </MoreWrap>
  )
}`, 7),
  l('TrustStamps', 'licence, insurance and warranty', 'Short statements of what protects the customer, each with its own icon.', `<TrustStamps items={[{ icon: 'shield', title: 'Licensed and insured', text: 'Cover for every job.' }, { icon: 'award', title: '90 day warranty', text: 'If it fails, we fix it free.' }, { icon: 'clock', title: 'On time or we say so', text: 'A call before we are late.' }]} />`, String.raw`
export function TrustStamps({ items = [] }: { items?: { icon?: string; title: string; text: string }[] }) {
  const icons: Record<string, React.ComponentType<{ className?: string }>> = { shield: IcShieldCheck, award: IcAward, clock: IcClock, lock: IcLock, heart: IcHeart, truck: IcTruck }
  return (
    <MoreWrap className="py-12 md:py-16">
      <ul className="grid gap-4 md:grid-cols-3">
        {items.map(it => { const I = icons[it.icon ?? 'shield'] ?? IcShieldCheck; return (
          <li key={it.title} className="flex items-start gap-4 rounded-2xl border border-dashed border-foreground/40 p-6"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-foreground text-foreground"><I className="h-6 w-6" /></span><div><p className="font-medium text-foreground">{it.title}</p><p className="mt-1 text-sm text-muted-foreground">{it.text}</p></div></li>
        ) })}
      </ul>
    </MoreWrap>
  )
}`, 6),
  l('TrustFlipCases', 'logo cards that turn over', 'Customer cards that turn over to show one line about the work you did for them.', `<TrustFlipCases title="Who we have worked with" items={[{ name: 'Sharma Electricals', back: 'Online catalogue and WhatsApp orders.' }, { name: 'Green Leaf Cafe', back: 'Table booking and a loyalty card.' }, { name: 'Bright Tuition', back: 'Fee reminders and a parents page.' }, { name: 'Patel Movers', back: 'Quotes in minutes, not days.' }]} />`, String.raw`
export function TrustFlipCases({ title = 'Who we have worked with', items = [] }: { title?: string; items?: { name: string; back: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} center />
      <div className="mt-12 grid grid-cols-2 gap-4 md:grid-cols-4">
        {items.map(it => (
          <div key={it.name} tabIndex={0} className="group h-40 [perspective:800px] FOCUS">
            <div className="relative h-full w-full rounded-2xl transition-transform duration-500 [transform-style:preserve-3d] group-hover:[transform:rotateY(180deg)] group-focus-visible:[transform:rotateY(180deg)]">
              <div className="absolute inset-0 flex items-center justify-center rounded-2xl border border-border bg-card p-4 text-center font-display text-xl text-foreground [backface-visibility:hidden]">{it.name}</div>
              <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-foreground p-5 text-center text-sm text-background [backface-visibility:hidden] [transform:rotateY(180deg)]">{it.back}</div>
            </div>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`, 8),
  l('TrustPaymentMethods', 'ways to pay', 'A tidy row of the ways a customer can pay, with a line about safety.', `<TrustPaymentMethods methods={['UPI', 'Visa', 'Mastercard', 'RuPay', 'Net banking', 'Cash on delivery']} note="Payments are made on your bank's own page. We never see your card." />`, String.raw`
export function TrustPaymentMethods({ methods = [], note }: { methods?: string[]; note?: string }) {
  return (
    <MoreWrap className="py-10 md:py-14">
      <div className="flex flex-col items-center gap-5 text-center">
        <ul className="flex flex-wrap justify-center gap-2" aria-label="Ways to pay">{methods.map(m => <li key={m} className="rounded-md border border-border bg-card px-3.5 py-1.5 text-sm font-medium text-foreground">{m}</li>)}</ul>
        {note && <p className="inline-flex items-center gap-2 text-sm text-muted-foreground"><IcLock className="h-4 w-4" aria-hidden="true" />{note}</p>}
      </div>
    </MoreWrap>
  )
}`, 5),
  l('TrustAwardsList', 'awards by year', 'A plain list of awards with the year first and who gave it.', `<TrustAwardsList title="Recognised" items={[{ year: '2025', award: 'Best neighbourhood business', by: 'Pune Business Forum' }, { year: '2023', award: 'Highest customer rating', by: 'City Listings' }, { year: '2021', award: 'Small business of the year', by: 'Chamber of Commerce' }]} />`, String.raw`
export function TrustAwardsList({ title = 'Recognised', items = [] }: { title?: string; items?: { year: string; award: string; by: string }[] }) {
  return (
    <MoreWrap>
      <div className="grid gap-10 md:grid-cols-12">
        <MoreHead title={title} className="md:col-span-4" />
        <ul className="divide-y divide-border border-y border-border md:col-span-8">{items.map(it => <li key={it.award} className="grid grid-cols-[4rem_1fr] items-baseline gap-4 py-5 sm:grid-cols-[5rem_1fr_auto]"><span className="font-mono text-sm tabular-nums text-muted-foreground">{it.year}</span><span className="text-lg text-foreground">{it.award}</span><span className="col-span-2 text-sm text-muted-foreground sm:col-span-1">{it.by}</span></li>)}</ul>
      </div>
    </MoreWrap>
  )
}`, 6),
  l('TrustGuaranteeThree', 'three promises, large', 'Three promises set large with a short sentence under each, for the fear that stops a purchase.', `<TrustGuaranteeThree title="Our promises" items={[{ title: 'Money back', text: 'Not happy in 30 days? You get all of it back.' }, { title: 'Free fix', text: 'If the work fails in 90 days, we redo it at no charge.' }, { title: 'No surprises', text: 'The price we quote is the price you pay.' }]} />`, String.raw`
export function TrustGuaranteeThree({ title = 'Our promises', items = [] }: { title?: string; items?: { title: string; text: string }[] }) {
  return (
    <MoreWrap>
      <MoreHead title={title} center />
      <ol className="mt-12 grid gap-10 md:grid-cols-3">
        {items.map((it, i) => (
          <li key={it.title} className="text-center md:text-left">
            <span className="font-display text-6xl leading-none text-primary">{i + 1}</span>
            <h3 className="mt-4 font-display text-2xl text-foreground">{it.title}</h3>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">{it.text}</p>
          </li>
        ))}
      </ol>
    </MoreWrap>
  )
}`, 6),
  l('TrustWorksWith', 'works with these tools', 'A slim strip of the services it works with, small and quiet.', `<TrustWorksWith label="Works with" names={['Google Sheets', 'WhatsApp', 'Razorpay', 'Tally', 'Zoho']} />`, String.raw`
export function TrustWorksWith({ label = 'Works with', names = [] }: { label?: string; names?: string[] }) {
  return (
    <div className="border-y border-border">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-center gap-x-8 gap-y-3 px-5 py-5 text-sm">
        <span className="text-muted-foreground">{label}</span>
        {names.map(n => <span key={n} className="inline-flex items-center gap-2 text-foreground"><IcLink2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />{n}</span>)}
      </div>
    </div>
  )
}`, 4),
]
