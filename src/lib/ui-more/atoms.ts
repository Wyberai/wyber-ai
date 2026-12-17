import { piece, ALL_WEB, type Piece, type PieceCategory } from './define'

const pad = (inner: string) => `<div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-6 p-8">${inner}</div>`
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const mk = (category: PieceCategory, prefix: string, credits = 2) => (id: string, label: string, blurb: string, usage: string, source: string): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds: ALL_WEB, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))

const badge = mk('Badges and labels', 'Badge')
export const BADGES: Piece[] = [
  badge('BadgeStatusDot', 'status dot', 'A coloured dot and a word: live, paused or off.', '<BadgeStatusDot state="live" label="Taking orders" /><BadgeStatusDot state="paused" label="Paused" /><BadgeStatusDot state="off" label="Closed" />', String.raw`
export function BadgeStatusDot({ state = 'live', label }: { state?: 'live' | 'paused' | 'off'; label?: string }) {
  const dot = state === 'live' ? 'bg-primary' : state === 'paused' ? 'bg-muted-foreground' : 'bg-destructive'
  const words = label ?? (state === 'live' ? 'Live' : state === 'paused' ? 'Paused' : 'Off')
  return (
    <span className="inline-flex items-center gap-2 text-sm text-foreground">
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', dot)} />
      {words}
    </span>
  )
}`),
  badge('BadgeCountBubble', 'count on an icon', 'An icon with a small number bubble, for unread or in the basket.', '<BadgeCountBubble count={3} label="Basket" /><BadgeCountBubble count={120} label="Messages" />', String.raw`
export function BadgeCountBubble({ count = 3, label = 'Basket', max = 99 }: { count?: number; label?: string; max?: number }) {
  return (
    <span className="relative inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border text-foreground" role="img" aria-label={label + ': ' + count}>
      <IcShoppingBag className="h-5 w-5" aria-hidden="true" />
      {count > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium leading-none text-primary-foreground">{count > max ? max + '+' : count}</span>}
    </span>
  )
}`),
  badge('BadgeCornerRibbon', 'corner ribbon', 'A diagonal ribbon across the corner of whatever it wraps.', '<BadgeCornerRibbon label="Popular"><div className="h-32 w-56 rounded-xl border border-border bg-card p-4 text-sm">Family pack</div></BadgeCornerRibbon>', String.raw`
export function BadgeCornerRibbon({ label = 'Popular', children }: { label?: string; children?: React.ReactNode }) {
  return (
    <div className="relative inline-block overflow-hidden rounded-xl">
      {children}
      <span className="absolute right-[-2.25rem] top-4 w-32 rotate-45 bg-primary py-1 text-center text-xs font-medium text-primary-foreground">{label}</span>
    </div>
  )
}`),
  badge('BadgeRating', 'rating chip', 'A star, the score and how many people gave it.', '<BadgeRating score={4.8} count={1204} />', String.raw`
export function BadgeRating({ score = 4.8, count = 1204 }: { score?: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-sm text-foreground">
      <IcStar className="h-4 w-4 fill-primary text-primary" aria-hidden="true" />
      <span className="font-medium tabular-nums">{score.toFixed(1)}</span>
      <span className="text-muted-foreground">({count.toLocaleString()})</span>
    </span>
  )
}`),
  badge('BadgeVerified', 'verified seal', 'A name followed by a seal that says it has been checked.', '<BadgeVerified name="Sharma Electricals" />', String.raw`
export function BadgeVerified({ name = 'Sharma Electricals', note = 'Checked by us' }: { name?: string; note?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-base font-medium text-foreground">
      {name}
      <span title={note} role="img" aria-label={note} className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><IcCheck className="h-3.5 w-3.5" aria-hidden="true" /></span>
    </span>
  )
}`),
  badge('BadgeNewPulse', 'new with a pulse', 'A small word with a ring that pulses once every few seconds.', '<BadgeNewPulse label="New" />', String.raw`
export function BadgeNewPulse({ label = 'New' }: { label?: string }) {
  return (
    <span className="relative inline-flex">
      <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-primary/30 [animation-duration:2.6s]" />
      <span className="relative rounded-full bg-primary px-3 py-0.5 text-xs font-medium text-primary-foreground">{label}</span>
    </span>
  )
}`),
  badge('BadgeTagList', 'removable tags', 'Tags a person can take away one by one.', '<BadgeTagList tags={["Vegetarian", "Under 30 minutes", "Spicy"]} />', String.raw`
export function BadgeTagList({ tags = ['Vegetarian', 'Under 30 minutes', 'Spicy'], onChange }: { tags?: string[]; onChange?: (tags: string[]) => void }) {
  const [list, setList] = useState(tags)
  const drop = (t: string) => { const next = list.filter(x => x !== t); setList(next); onChange?.(next) }
  return (
    <ul className="flex flex-wrap gap-2">
      {list.map(t => (
        <li key={t} className="inline-flex items-center gap-1 rounded-md bg-muted py-1 pl-3 pr-1 text-sm text-foreground">
          {t}
          <button type="button" aria-label={'Remove ' + t} onClick={() => drop(t)} className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground FOCUS"><IcX className="h-3.5 w-3.5" aria-hidden="true" /></button>
        </li>
      ))}
    </ul>
  )
}`),
  badge('BadgeDelta', 'change since before', 'An arrow and a percentage, up or down, for how a number moved.', '<BadgeDelta value={12.4} /><BadgeDelta value={-3.1} />', String.raw`
export function BadgeDelta({ value = 12.4, suffix = '%' }: { value?: number; suffix?: string }) {
  const up = value >= 0
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-sm font-medium tabular-nums', up ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive')}>
      {up ? <IcArrowUpRight className="h-4 w-4" aria-hidden="true" /> : <IcArrowDownRight className="h-4 w-4" aria-hidden="true" />}
      {Math.abs(value).toFixed(1)}{suffix}
      <span className="sr-only">{up ? ' up' : ' down'}</span>
    </span>
  )
}`),
  badge('BadgeStockLeft', 'stock left', 'How many are left, with a short bar that shrinks as stock does.', '<BadgeStockLeft left={3} of={12} />', String.raw`
export function BadgeStockLeft({ left = 3, of = 12 }: { left?: number; of?: number }) {
  const share = Math.max(0, Math.min(1, left / Math.max(1, of)))
  return (
    <span className="inline-flex flex-col gap-1.5 text-sm text-foreground">
      <span>{left === 0 ? 'Sold out' : left <= 5 ? 'Only ' + left + ' left' : left + ' in stock'}</span>
      <span aria-hidden="true" className="h-1.5 w-32 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full rounded-full', left <= 5 ? 'bg-destructive' : 'bg-primary')} style={{ width: share * 100 + '%' }} /></span>
    </span>
  )
}`),
  badge('BadgeDiscount', 'discount tag', 'A tag with a notched edge showing the amount off.', '<BadgeDiscount value="20% off" />', String.raw`
export function BadgeDiscount({ value = '20% off' }: { value?: string }) {
  return (
    <span className="relative inline-flex items-center rounded-r-md bg-primary py-1 pl-5 pr-3 text-sm font-medium text-primary-foreground">
      <span aria-hidden="true" className="absolute left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-background" />
      {value}
    </span>
  )
}`),
  badge('BadgeCountdown', 'time left', 'A clock and the time left, counting down each second.', '<BadgeCountdown minutes={90} />', String.raw`
export function BadgeCountdown({ minutes = 90, label = 'Offer ends in' }: { minutes?: number; label?: string }) {
  const [left, setLeft] = useState(minutes * 60)
  useEffect(() => { const t = setInterval(() => setLeft(s => Math.max(0, s - 1)), 1000); return () => clearInterval(t) }, [])
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <span className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground">
      <IcClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono tabular-nums">{two(Math.floor(left / 3600))}:{two(Math.floor((left % 3600) / 60))}:{two(left % 60)}</span>
    </span>
  )
}`),
  badge('BadgeCategoryPill', 'category pill', 'An outlined pill with a small icon in front, for a type or a topic.', '<BadgeCategoryPill label="Recipes" /><BadgeCategoryPill label="Offers" />', String.raw`
export function BadgeCategoryPill({ label = 'Recipes', href }: { label?: string; href?: string }) {
  const inner = <><IcTag className="h-3.5 w-3.5" aria-hidden="true" />{label}</>
  const cls = 'inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-foreground transition-colors hover:bg-muted FOCUS'
  return href ? <a href={href} className={cls}>{inner}</a> : <span className={cls}>{inner}</span>
}`),
]

const avatar = mk('Avatars and people', 'Avatar')
export const AVATARS: Piece[] = [
  avatar('AvatarFanOut', 'fans out on hover', 'Overlapping faces that spread apart when you point at them.', '<AvatarFanOut names={["Asha Rao", "Dev Patel", "Meera Iyer", "Kabir Shah"]} />', String.raw`
export function AvatarFanOut({ names = ['Asha Rao', 'Dev Patel', 'Meera Iyer', 'Kabir Shah'] }: { names?: string[] }) {
  return (
    <div className="group flex items-center" role="group" aria-label={names.length + ' people'}>
      {names.map(n => (
        <span key={n} title={n} className="-ml-4 flex h-11 w-11 items-center justify-center rounded-full border-2 border-background bg-muted text-xs font-medium text-foreground transition-[margin] duration-300 first:ml-0 group-hover:ml-1.5 group-focus-within:ml-1.5">{n.split(' ').map(w => w[0]).slice(0, 2).join('')}</span>
      ))}
    </div>
  )
}`),
  avatar('AvatarStatusRing', 'status ring', 'A round photo with a ring that shows whether the person is available.', '<AvatarStatusRing name="Dr Rao" status="available" />', String.raw`
export function AvatarStatusRing({ name = 'Dr Rao', status = 'available', src }: { name?: string; status?: 'available' | 'busy' | 'away'; src?: string }) {
  const ring = status === 'available' ? 'ring-primary' : status === 'busy' ? 'ring-destructive' : 'ring-border'
  return (
    <span className="inline-flex flex-col items-center gap-2 text-center">
      <span className={cn('flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-muted text-base font-medium text-foreground ring-2 ring-offset-2 ring-offset-background', ring)}>
        {src ? <img src={src} alt={name} className="h-full w-full object-cover" /> : name.split(' ').map(w => w[0]).slice(0, 2).join('')}
      </span>
      <span className="text-sm text-foreground">{name}<span className="block text-xs capitalize text-muted-foreground">{status}</span></span>
    </span>
  )
}`),
  avatar('AvatarInitials', 'coloured initials', 'Letters on a colour chosen from the name, so each person looks different.', '<AvatarInitials name="Priya Menon" /><AvatarInitials name="Rohan Gupta" /><AvatarInitials name="Sana Khan" />', String.raw`
export function AvatarInitials({ name = 'Priya Menon', size = 44 }: { name?: string; size?: number }) {
  const tones = ['bg-primary text-primary-foreground', 'bg-secondary text-secondary-foreground', 'bg-accent text-accent-foreground', 'bg-foreground text-background', 'bg-muted text-foreground']
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return (
    <span role="img" aria-label={name} style={{ width: size, height: size }} className={cn('inline-flex items-center justify-center rounded-full text-sm font-medium', tones[h % tones.length])}>
      {name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}
    </span>
  )
}`),
  avatar('AvatarPersonRow', 'person with role', 'A photo, a name and what they do, side by side.', '<AvatarPersonRow name="Meera Iyer" role="Head pastry chef" />', String.raw`
export function AvatarPersonRow({ name = 'Meera Iyer', role = 'Head pastry chef', src }: { name?: string; role?: string; src?: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-medium text-foreground">
        {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : name.split(' ').map(w => w[0]).slice(0, 2).join('')}
      </span>
      <div className="min-w-0">
        <p className="truncate text-base font-medium text-foreground">{name}</p>
        <p className="truncate text-sm text-muted-foreground">{role}</p>
      </div>
    </div>
  )
}`),
  avatar('AvatarJoinedBy', 'joined by', 'A few faces and a sentence that says how many others joined.', '<AvatarJoinedBy names={["Asha Rao", "Dev Patel", "Meera Iyer"]} text="Joined by 1,200 neighbours this month" />', String.raw`
export function AvatarJoinedBy({ names = ['Asha Rao', 'Dev Patel', 'Meera Iyer'], text = 'Joined by 1,200 neighbours this month' }: { names?: string[]; text?: string }) {
  return (
    <div className="inline-flex items-center gap-4 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-5">
      <span className="flex">
        {names.slice(0, 4).map(n => <span key={n} title={n} className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-card bg-muted text-xs font-medium text-foreground first:ml-0">{n[0]}</span>)}
      </span>
      <span className="text-sm text-foreground">{text}</span>
    </div>
  )
}`),
  avatar('AvatarSquareBadge', 'rounded square with a mark', 'A soft square photo with a small tick in the corner.', '<AvatarSquareBadge name="Studio Nine" />', String.raw`
export function AvatarSquareBadge({ name = 'Studio Nine', src }: { name?: string; src?: string }) {
  return (
    <span className="relative inline-flex">
      <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-muted font-display text-2xl text-foreground">
        {src ? <img src={src} alt={name} className="h-full w-full object-cover" /> : name[0]}
      </span>
      <span aria-hidden="true" className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-lg border-2 border-background bg-primary text-primary-foreground"><IcCheck className="h-4 w-4" /></span>
    </span>
  )
}`),
  avatar('AvatarOnline', 'online dot', 'A small round photo with a dot for online, and a line that says since when.', '<AvatarOnline name="Kabir Shah" online since="Online now" />', String.raw`
export function AvatarOnline({ name = 'Kabir Shah', online = true, since = 'Online now', src }: { name?: string; online?: boolean; since?: string; src?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="relative inline-flex">
        <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-medium text-foreground">{src ? <img src={src} alt="" className="h-full w-full object-cover" /> : name[0]}</span>
        <span aria-hidden="true" className={cn('absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background', online ? 'bg-primary' : 'bg-muted-foreground')} />
      </span>
      <span className="text-sm"><span className="block font-medium text-foreground">{name}</span><span className="block text-muted-foreground">{online ? since : 'Offline'}</span></span>
    </div>
  )
}`),
  avatar('AvatarUpload', 'upload your photo', 'A round photo with a camera on it; pick a file and it appears at once.', '<AvatarUpload name="Your name" />', String.raw`
export function AvatarUpload({ name = 'Your name', onFile }: { name?: string; onFile?: (f: File) => void }) {
  const [url, setUrl] = useState('')
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setUrl(URL.createObjectURL(f))
    onFile?.(f)
  }
  return (
    <label className="relative inline-flex h-24 w-24 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-foreground/40 bg-muted text-foreground">
      {url ? <img src={url} alt={name} className="h-full w-full object-cover" /> : <span className="text-2xl font-medium">{name[0]}</span>}
      <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-foreground/70 py-1.5 text-xs text-background"><IcCamera className="h-3.5 w-3.5" aria-hidden="true" />Change</span>
      <input type="file" accept="image/*" className="sr-only" onChange={pick} aria-label="Choose a photo" />
    </label>
  )
}`),
]

const loader = mk('Loaders and progress', 'Loader')
export const LOADERS: Piece[] = [
  loader('LoaderDots', 'three dots', 'Three dots that bounce in turn.', '<LoaderDots label="Loading" />', String.raw`
export function LoaderDots({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5">
      {[0, 1, 2].map(i => <motion.span key={i} aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-foreground" animate={{ y: [0, -6, 0] }} transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.12 }} />)}
      <span className="sr-only">{label}</span>
    </span>
  )
}`),
  loader('LoaderEqualizer', 'equalizer bars', 'Five bars that rise and fall like a sound meter.', '<LoaderEqualizer />', String.raw`
export function LoaderEqualizer({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex h-8 items-end gap-1">
      {[0.5, 1, 0.7, 0.9, 0.4].map((h, i) => <motion.span key={i} aria-hidden="true" className="w-1.5 rounded-sm bg-primary" style={{ height: h * 32 }} animate={{ scaleY: [1, 0.35, 1] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.1 }} />)}
      <span className="sr-only">{label}</span>
    </span>
  )
}`),
  loader('LoaderBlinkCursor', 'thinking with a cursor', 'A short word and a blinking cursor, for something being worked out.', '<LoaderBlinkCursor label="Working it out" />', String.raw`
export function LoaderBlinkCursor({ label = 'Working it out' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-baseline font-mono text-sm text-foreground">
      {label}
      <motion.span aria-hidden="true" className="ml-1 inline-block h-4 w-2 translate-y-0.5 bg-foreground" animate={{ opacity: [1, 0, 1] }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} />
    </span>
  )
}`),
  loader('LoaderFourBlocks', 'four blocks in turn', 'Four small squares that light up one after the other.', '<LoaderFourBlocks />', String.raw`
export function LoaderFourBlocks({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-grid grid-cols-2 gap-1.5">
      {[0, 1, 3, 2].map((o, i) => <motion.span key={i} aria-hidden="true" className="h-4 w-4 rounded-sm bg-primary" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.2, repeat: Infinity, delay: o * 0.2 }} />)}
      <span className="sr-only">{label}</span>
    </span>
  )
}`),
  loader('LoaderRowsSkeleton', 'list placeholder', 'Rows with a round picture and two lines, for a list that is loading.', '<LoaderRowsSkeleton rows={4} />', String.raw`
export function LoaderRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="w-full max-w-md animate-pulse space-y-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="h-11 w-11 rounded-full bg-muted" />
          <div className="flex-1 space-y-2"><div className="h-3.5 w-2/3 rounded bg-muted" /><div className="h-3 w-1/3 rounded bg-muted" /></div>
        </div>
      ))}
    </div>
  )
}`),
  loader('LoaderBarPercent', 'bar with percent', 'A bar that fills to a number, with the number beside it.', '<LoaderBarPercent value={64} label="Uploading photos" />', String.raw`
export function LoaderBarPercent({ value = 64, label = 'Uploading photos' }: { value?: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="w-full max-w-sm">
      <div className="mb-2 flex justify-between text-sm text-foreground"><span>{label}</span><span className="tabular-nums text-muted-foreground">{v}%</span></div>
      <div role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: v + '%' }} /></div>
    </div>
  )
}`),
  loader('LoaderStepsDone', 'steps done', 'A row of steps, the finished ones filled, with the current one named.', '<LoaderStepsDone steps={["Cart", "Address", "Payment", "Done"]} current={2} />', String.raw`
export function LoaderStepsDone({ steps = ['Cart', 'Address', 'Payment', 'Done'], current = 2 }: { steps?: string[]; current?: number }) {
  return (
    <div className="w-full max-w-md">
      <div className="flex gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={current}>
        {steps.map((s, i) => <span key={s} className={cn('h-1.5 flex-1 rounded-full', i < current ? 'bg-primary' : 'bg-muted')} />)}
      </div>
      <p className="mt-3 text-sm text-foreground">Step {Math.min(current + 1, steps.length)} of {steps.length}: <span className="text-muted-foreground">{steps[Math.min(current, steps.length - 1)]}</span></p>
    </div>
  )
}`),
  loader('LoaderTopSweep', 'sweeping top bar', 'A thin bar that sweeps across the top, like a page changing.', '<LoaderTopSweep />', String.raw`
export function LoaderTopSweep({ label = 'Loading page' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="relative h-1 w-full max-w-md overflow-hidden rounded-full bg-muted">
      <motion.span aria-hidden="true" className="absolute inset-y-0 w-1/3 rounded-full bg-primary" animate={{ x: ['-100%', '300%'] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }} />
    </div>
  )
}`),
  loader('LoaderPictureBreath', 'picture breathing', 'A picture-shaped block that fades in and out while the picture loads.', '<LoaderPictureBreath ratio="4/3" />', String.raw`
export function LoaderPictureBreath({ ratio = '4/3' }: { ratio?: string }) {
  return (
    <div role="status" aria-label="Loading picture" style={{ aspectRatio: ratio }} className="relative flex w-72 items-center justify-center overflow-hidden rounded-2xl bg-muted">
      <motion.span aria-hidden="true" className="absolute inset-0 bg-foreground/5" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.8, repeat: Infinity }} />
      <IcImage className="relative h-8 w-8 text-muted-foreground" aria-hidden="true" />
    </div>
  )
}`),
  loader('LoaderOrbit', 'two dots in orbit', 'Two dots chasing each other round a small circle.', '<LoaderOrbit />', String.raw`
export function LoaderOrbit({ size = 40, label = 'Loading' }: { size?: number; label?: string }) {
  return (
    <span role="status" aria-label={label} style={{ width: size, height: size }} className="relative inline-block animate-spin [animation-duration:1.4s]">
      <span aria-hidden="true" className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 rounded-full bg-primary" />
      <span aria-hidden="true" className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-foreground/40" />
    </span>
  )
}`),
]

const bgm = mk('Backgrounds', 'Background', 3)
const bgUse = (id: string) => `<${id} className="rounded-2xl border border-border"><div className="px-8 py-20 text-center"><p className="font-display text-3xl text-foreground">A calm place to put words</p></div></${id}>`
const bg = (id: string, label: string, blurb: string, style: string) => bgm(id, label, blurb, bgUse(id), String.raw`
export function ${id}({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <div className={cn('relative overflow-hidden bg-background', className)} style={${style}}>{children}</div>
}`)
export const BACKGROUNDS: Piece[] = [
  bg('BgConcentricRings', 'concentric rings', 'Thin rings spreading out from below, like ripples.', "{ backgroundImage: 'repeating-radial-gradient(circle at 50% 130%, transparent 0 26px, hsl(var(--border)) 26px 27px)' }"),
  bg('BgDotMatrix', 'dot matrix', 'Evenly spaced dots, quiet enough to read over.', "{ backgroundImage: 'radial-gradient(hsl(var(--foreground) / 0.2) 1px, transparent 1px)', backgroundSize: '20px 20px' }"),
  bg('BgScanlines', 'scan lines', 'Very fine horizontal lines, like an old screen.', "{ backgroundImage: 'repeating-linear-gradient(to bottom, hsl(var(--foreground) / 0.07) 0 1px, transparent 1px 4px)' }"),
  bg('BgBlueprint', 'blueprint', 'A fine grid with a stronger line every fifth square.', "{ backgroundImage: 'linear-gradient(to right, hsl(var(--border)) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px), linear-gradient(to right, hsl(var(--foreground) / 0.18) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--foreground) / 0.18) 1px, transparent 1px)', backgroundSize: '20px 20px, 20px 20px, 100px 100px, 100px 100px' }"),
  bg('BgRuledPaper', 'ruled paper', 'Horizontal lines like a notebook page.', "{ backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 31px, hsl(var(--border)) 31px 32px)' }"),
  bg('BgChecker', 'soft checks', 'Large soft squares in two close tones.', "{ backgroundImage: 'conic-gradient(hsl(var(--muted)) 25%, transparent 0 50%, hsl(var(--muted)) 0 75%, transparent 0)', backgroundSize: '48px 48px' }"),
  bg('BgVerticalStripes', 'vertical stripes', 'Evenly spaced upright lines, like fabric.', "{ backgroundImage: 'repeating-linear-gradient(90deg, hsl(var(--border)) 0 1px, transparent 1px 28px)' }"),
  bg('BgFadingGrid', 'grid that fades out', 'A grid that is clear at the edges and fades towards the middle.', "{ backgroundImage: 'linear-gradient(to right, hsl(var(--border)) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px)', backgroundSize: '36px 36px', WebkitMaskImage: 'radial-gradient(ellipse at center, transparent 20%, black 85%)', maskImage: 'radial-gradient(ellipse at center, transparent 20%, black 85%)' }"),
  bg('BgHalftone', 'halftone dots', 'Larger dots that thin out downwards, like a printed poster.', "{ backgroundImage: 'radial-gradient(circle, hsl(var(--foreground) / 0.28) 1.6px, transparent 1.7px)', backgroundSize: '14px 14px', WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)', maskImage: 'linear-gradient(to bottom, black, transparent)' }"),
  bg('BgCrossHatch', 'crosshatch', 'Two sets of crossing lines, close together.', "{ backgroundImage: 'repeating-linear-gradient(45deg, hsl(var(--border)) 0 1px, transparent 1px 12px), repeating-linear-gradient(-45deg, hsl(var(--border)) 0 1px, transparent 1px 12px)' }"),
]
