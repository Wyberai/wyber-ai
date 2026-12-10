import { piece, PRODUCT, type Piece, type PieceCategory } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const pad = (inner: string) => `<div className="mx-auto max-w-4xl p-6">${inner}</div>`
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 5): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds: PRODUCT, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))
const ICONS = String.raw`const NvIcons: Record<string, React.ComponentType<{ className?: string }>> = { home: IcHome, users: IcUsers, calendar: IcCalendar, settings: IcSettings, inbox: IcInbox, chart: IcBarChart3, list: IcList, grid: IcLayoutGrid, bell: IcBell, folder: IcFolder, receipt: IcReceipt, package: IcPackage }`

const n = mk('App navigation', 'Nav')
export const APP_NAV: Piece[] = [
  n('NavIconRail', 'slim rail of icons', 'A narrow strip of icons down the side, with a name that appears on hover and a bar on the current one.', '<div className="flex h-80"><NavIconRail items={[{ icon: "home", label: "Home" }, { icon: "calendar", label: "Bookings" }, { icon: "users", label: "Customers" }, { icon: "chart", label: "Reports" }, { icon: "settings", label: "Settings" }]} /></div>', ICONS + String.raw`
export function NavIconRail({ items = [], current = 0, onPick }: { items?: { icon: string; label: string }[]; current?: number; onPick?: (i: number) => void }) {
  const [on, setOn] = useState(current)
  return (
    <nav aria-label="Main" className="flex w-16 flex-col items-center gap-1 rounded-2xl border border-border bg-card py-3">
      {items.map((it, i) => { const I = NvIcons[it.icon] ?? IcHome; return (
        <button key={it.label} type="button" aria-label={it.label} aria-current={i === on ? 'page' : undefined} onClick={() => { setOn(i); onPick?.(i) }} className={cn('group relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors FOCUS', i === on ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
          {i === on && <span aria-hidden="true" className="absolute -left-2 h-5 w-1 rounded-r bg-primary" />}<I className="h-5 w-5" />
          <span role="tooltip" className="pointer-events-none absolute left-full z-10 ml-3 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{it.label}</span>
        </button>
      ) })}
    </nav>
  )
}`),
  n('NavTabsSlide', 'tabs with a sliding underline', 'Tabs along the top where the underline slides to the one you choose.', '<NavTabsSlide tabs={["Overview", "Bookings", "Customers", "Invoices"]} />', String.raw`
export function NavTabsSlide({ tabs = [], onPick }: { tabs?: string[]; onPick?: (t: string) => void }) {
  const [on, setOn] = useState(0)
  const uid = React.useId()
  return (
    <div role="tablist" className="flex gap-6 overflow-x-auto border-b border-border">
      {tabs.map((t, i) => <button key={t} type="button" role="tab" aria-selected={i === on} onClick={() => { setOn(i); onPick?.(t) }} className={cn('relative shrink-0 pb-3 text-sm transition-colors FOCUS', i === on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>{t}{i === on && <motion.span layoutId={uid} className="absolute inset-x-0 -bottom-px h-0.5 rounded bg-primary" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}</button>)}
    </div>
  )
}`, 4),
  n('NavSidebarGroups', 'sidebar with folding groups', 'A sidebar whose sections fold shut, with a small count beside the busy ones.', '<div className="h-96 w-64"><NavSidebarGroups groups={[{ title: "Work", items: [{ label: "Bookings", count: 6 }, { label: "Customers" }, { label: "Invoices", count: 2 }] }, { title: "Shop", items: [{ label: "Products" }, { label: "Orders", count: 14 }] }, { title: "Account", items: [{ label: "Team" }, { label: "Billing" }] }]} /></div>', String.raw`
export function NavSidebarGroups({ groups = [] }: { groups?: { title: string; items: { label: string; count?: number }[] }[] }) {
  const [shut, setShut] = useState<string[]>([])
  const [on, setOn] = useState(groups[0]?.items[0]?.label ?? '')
  return (
    <nav aria-label="Sections" className="h-full overflow-y-auto rounded-2xl border border-border bg-card p-3">
      {groups.map(g => { const open = !shut.includes(g.title); return (
        <div key={g.title} className="mb-1">
          <button type="button" aria-expanded={open} onClick={() => setShut(s => open ? [...s, g.title] : s.filter(x => x !== g.title))} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground FOCUS">{g.title}<IcChevronDown className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} aria-hidden="true" /></button>
          {open && <ul>{g.items.map(it => <li key={it.label}><button type="button" aria-current={on === it.label ? 'page' : undefined} onClick={() => setOn(it.label)} className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors FOCUS', on === it.label ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground')}>{it.label}{it.count ? <span className="rounded-full bg-primary/10 px-2 text-xs tabular-nums text-primary">{it.count}</span> : null}</button></li>)}</ul>}
        </div>
      ) })}
    </nav>
  )
}`, 6),
  n('NavTopBarApp', 'app top bar with search and menu', 'A top bar with the name, a search box that shows its shortcut, a bell and a person menu.', '<NavTopBarApp brand="Spoke and Chain" user="Asha Rao" unread={3} />', String.raw`
export function NavTopBarApp({ brand = 'Spoke and Chain', user = 'Asha Rao', unread = 0 }: { brand?: string; user?: string; unread?: number }) {
  return (
    <header className="flex h-14 items-center gap-4 rounded-2xl border border-border bg-card px-4">
      <span className="font-display text-lg text-foreground">{brand}</span>
      <label className="relative ml-4 hidden max-w-sm flex-1 sm:block"><span className="sr-only">Search</span><IcSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input placeholder="Search anything" className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-14 text-sm text-foreground placeholder:text-muted-foreground FOCUS" /><kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border px-1.5 text-[11px] text-muted-foreground">Ctrl K</kbd></label>
      <span className="ml-auto flex items-center gap-2">
        <button type="button" aria-label={'Notifications, ' + unread + ' new'} className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground FOCUS"><IcBell className="h-5 w-5" aria-hidden="true" />{unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary" />}</button>
        <button type="button" className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-muted FOCUS"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(user)}</span><span className="hidden text-sm text-foreground md:block">{user}</span><IcChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" /></button>
      </span>
    </header>
  )
}`, 6),
  n('NavWorkspaceSwitcher', 'switch between businesses', 'A button showing the current business that opens a list to switch to another.', '<NavWorkspaceSwitcher spaces={[{ name: "Spoke and Chain", role: "Owner" }, { name: "Pune Cycle Club", role: "Admin" }, { name: "Weekend Rides", role: "Member" }]} />', String.raw`
export function NavWorkspaceSwitcher({ spaces = [], onPick }: { spaces?: { name: string; role?: string }[]; onPick?: (n: string) => void }) {
  const [open, setOpen] = useState(false)
  const [on, setOn] = useState(spaces[0]?.name ?? '')
  return (
    <div className="relative inline-block text-left">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-11 items-center gap-3 rounded-xl border border-border bg-card pl-2 pr-3 transition-colors hover:bg-muted FOCUS"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-foreground font-display text-background">{on[0]}</span><span className="text-sm font-medium text-foreground">{on}</span><IcChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" /></button>
      {open && <ul role="listbox" className="absolute z-10 mt-2 w-64 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-md">{spaces.map(s => <li key={s.name} role="option" aria-selected={s.name === on}><button type="button" onClick={() => { setOn(s.name); setOpen(false); onPick?.(s.name) }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted FOCUS"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-muted text-xs font-medium text-foreground">{s.name[0]}</span><span className="flex-1 text-sm"><span className="block text-foreground">{s.name}</span><span className="block text-xs text-muted-foreground">{s.role}</span></span>{s.name === on && <IcCheck className="h-4 w-4 text-primary" aria-hidden="true" />}</button></li>)}</ul>}
    </div>
  )
}`, 5),
  n('NavViewSwitcher', 'list, board or calendar', 'Three views of the same things in one small bar, each with an icon and a word.', '<NavViewSwitcher views={["List", "Board", "Calendar"]} />', String.raw`
export function NavViewSwitcher({ views = ['List', 'Board', 'Calendar'], onPick }: { views?: string[]; onPick?: (v: string) => void }) {
  const [on, setOn] = useState(views[0])
  const icon = (v: string) => /board|grid|kanban/i.test(v) ? IcLayoutGrid : /cal/i.test(v) ? IcCalendar : IcList
  return (
    <div role="group" aria-label="View" className="inline-flex rounded-lg border border-border bg-card p-0.5">{views.map(v => { const I = icon(v); return <button key={v} type="button" aria-pressed={v === on} onClick={() => { setOn(v); onPick?.(v) }} className={cn('inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm transition-colors FOCUS', v === on ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}><I className="h-4 w-4" aria-hidden="true" />{v}</button> })}</div>
  )
}`, 4),
  n('NavPageHeader', 'page title with trail, action and tabs', 'The top of a page: a small trail above, the title and a sentence, a main button, and tabs beneath.', '<NavPageHeader trail={["Customers", "Anita Deshmukh"]} title="Anita Deshmukh" text="Customer since March 2022. 14 orders." action="Add a note" tabs={["Overview", "Orders", "Notes"]} />', String.raw`
export function NavPageHeader({ trail = [], title = 'Anita Deshmukh', text, action, tabs = [] }: { trail?: string[]; title?: string; text?: string; action?: string; tabs?: string[] }) {
  const [on, setOn] = useState(0)
  return (
    <header className="border-b border-border pb-0">
      <nav aria-label="Trail" className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground">{trail.map((t, i) => <span key={t} className="flex items-center gap-1.5">{i > 0 && <IcChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}<span className={i === trail.length - 1 ? 'text-foreground' : ''}>{t}</span></span>)}</nav>
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="font-display text-3xl text-foreground">{title}</h1>{text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}</div>{action && <button type="button" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS"><IcPlus className="h-4 w-4" aria-hidden="true" />{action}</button>}</div>
      {tabs.length > 0 && <div role="tablist" className="mt-6 flex gap-6">{tabs.map((t, i) => <button key={t} type="button" role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={cn('-mb-px border-b-2 pb-3 text-sm transition-colors FOCUS', i === on ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>{t}</button>)}</div>}
    </header>
  )
}`, 6),
  n('NavUserMenu', 'person menu', 'A round picture that opens a card with the name, email, links and a log out button.', '<div className="flex justify-end"><NavUserMenu name="Asha Rao" email="Owner account" /></div>', String.raw`
export function NavUserMenu({ name = 'Asha Rao', email = 'asha@spokeandchain.in', links = [{ label: 'Your profile', href: '#profile' }, { label: 'Billing', href: '#billing' }, { label: 'Help', href: '#help' }], onLogout }: { name?: string; email?: string; links?: { label: string; href: string }[]; onLogout?: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }; const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; document.addEventListener('mousedown', out); document.addEventListener('keydown', esc); return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) } }, [])
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(!open)} className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground ring-offset-2 ring-offset-background transition-shadow hover:ring-2 hover:ring-border FOCUS">{moreInitials(name)}</button>
      {open && <div role="menu" className="absolute right-0 z-10 mt-2 w-64 overflow-hidden rounded-xl border border-border bg-popover shadow-md"><div className="border-b border-border px-4 py-3"><p className="text-sm font-medium text-foreground">{name}</p><p className="truncate text-xs text-muted-foreground">{email}</p></div>{links.map(l => <a key={l.href} role="menuitem" href={l.href} className="block px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{l.label}</a>)}<button type="button" role="menuitem" onClick={onLogout} className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-sm text-destructive transition-colors hover:bg-muted FOCUS"><IcLogOut className="h-4 w-4" aria-hidden="true" />Log out</button></div>}
    </div>
  )
}`, 6),
  n('NavNumberedPages', 'page numbers with gaps', 'Numbered page buttons with dots where pages are skipped, and next and back.', '<NavNumberedPages pages={24} />', String.raw`
export function NavNumberedPages({ pages = 24, start = 1, onPick }: { pages?: number; start?: number; onPick?: (p: number) => void }) {
  const [cur, setCur] = useState(start)
  const go = (p: number) => { const x = Math.max(1, Math.min(pages, p)); setCur(x); onPick?.(x) }
  const set = Array.from(new Set([1, 2, cur - 1, cur, cur + 1, pages - 1, pages])).filter(p => p >= 1 && p <= pages).sort((a, b) => a - b)
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      <button type="button" aria-label="Previous page" disabled={cur === 1} onClick={() => go(cur - 1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-foreground transition-colors hover:bg-muted disabled:opacity-40 FOCUS"><IcChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
      {set.map((p, i) => <span key={p} className="flex items-center gap-1">{i > 0 && p - set[i - 1] > 1 && <span aria-hidden="true" className="px-1 text-muted-foreground">...</span>}<button type="button" aria-current={p === cur ? 'page' : undefined} onClick={() => go(p)} className={cn('h-9 min-w-9 rounded-lg px-2 text-sm tabular-nums transition-colors FOCUS', p === cur ? 'bg-foreground text-background' : 'text-foreground hover:bg-muted')}>{p}</button></span>)}
      <button type="button" aria-label="Next page" disabled={cur === pages} onClick={() => go(cur + 1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-foreground transition-colors hover:bg-muted disabled:opacity-40 FOCUS"><IcChevronRight className="h-4 w-4" aria-hidden="true" /></button>
    </nav>
  )
}`, 4),
  n('NavOnThisPage', 'contents that follow your reading', 'A short contents list at the side that lights the section you are reading and jumps to the others.', '<NavOnThisPage items={[{ id: "start", label: "Getting started" }, { id: "bookings", label: "Taking bookings" }, { id: "payments", label: "Getting paid" }, { id: "help", label: "Getting help" }]} />', String.raw`
export function NavOnThisPage({ items = [], title = 'On this page' }: { items?: { id: string; label: string }[]; title?: string }) {
  const [on, setOn] = useState(items[0]?.id ?? '')
  useEffect(() => {
    const els = items.map(i => document.getElementById(i.id)).filter(Boolean) as HTMLElement[]
    if (!els.length || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => { const v = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setOn(v.target.id) }, { rootMargin: '-20% 0px -70% 0px' })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [items])
  return (
    <nav aria-label={title} className="w-56 text-sm"><p className="mb-3 font-medium text-foreground">{title}</p><ul className="space-y-1 border-l border-border">{items.map(i => <li key={i.id}><a href={'#' + i.id} onClick={() => setOn(i.id)} aria-current={on === i.id ? 'true' : undefined} className={cn('-ml-px block border-l-2 py-1.5 pl-4 transition-colors FOCUS', on === i.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>{i.label}</a></li>)}</ul></nav>
  )
}`, 4),
  n('NavClosableTabs', 'open items as closable tabs', 'Tabs for the things you have open, each with a small close button, and one that adds another.', '<NavClosableTabs tabs={["Order 1042", "Anita Deshmukh", "Price list"]} />', String.raw`
export function NavClosableTabs({ tabs = [], onClose }: { tabs?: string[]; onClose?: (t: string) => void }) {
  const [list, setList] = useState(tabs)
  const [on, setOn] = useState(tabs[0] ?? '')
  const close = (t: string) => { const next = list.filter(x => x !== t); setList(next); if (on === t) setOn(next[0] ?? ''); onClose?.(t) }
  return (
    <div role="tablist" className="flex items-end gap-1 overflow-x-auto border-b border-border">
      {list.map(t => <div key={t} className={cn('group flex shrink-0 items-center gap-1 rounded-t-lg border border-b-0 py-1 pl-3 pr-1', t === on ? 'border-border bg-card' : 'border-transparent hover:bg-muted/60')}><button type="button" role="tab" aria-selected={t === on} onClick={() => setOn(t)} className="py-1 text-sm text-foreground FOCUS">{t}</button><button type="button" aria-label={'Close ' + t} onClick={() => close(t)} className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground FOCUS"><IcX className="h-3.5 w-3.5" aria-hidden="true" /></button></div>)}
      <button type="button" aria-label="Open another" onClick={() => setList(l => [...l, 'New ' + (l.length + 1)])} className="mb-1 ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground FOCUS"><IcPlus className="h-4 w-4" aria-hidden="true" /></button>
    </div>
  )
}`, 5),
  n('NavStepRail', 'steps down the side with their state', 'A vertical list of steps showing which are done, which is current and which are still ahead.', '<NavStepRail steps={["Your business", "Opening hours", "Services and prices", "Payments", "Go live"]} current={2} />', String.raw`
export function NavStepRail({ steps = [], current = 0 }: { steps?: string[]; current?: number }) {
  return (
    <ol aria-label="Steps" className="w-60">{steps.map((s, i) => { const done = i < current, now = i === current; return (
      <li key={s} aria-current={now ? 'step' : undefined} className="relative flex gap-3 pb-7 last:pb-0">
        {i < steps.length - 1 && <span aria-hidden="true" className={cn('absolute left-[0.8125rem] top-7 h-[calc(100%-1.75rem)] w-px', done ? 'bg-primary' : 'bg-border')} />}
        <span className={cn('relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums', done ? 'border-primary bg-primary text-primary-foreground' : now ? 'border-foreground bg-background text-foreground' : 'border-border bg-background text-muted-foreground')}>{done ? <IcCheck className="h-4 w-4" aria-hidden="true" /> : i + 1}</span>
        <span className={cn('pt-1 text-sm', now ? 'font-medium text-foreground' : done ? 'text-foreground' : 'text-muted-foreground')}>{s}<span className="sr-only">{done ? ' (done)' : now ? ' (current)' : ''}</span></span>
      </li>
    ) })}</ol>
  )
}`, 5),
]

const fb = mk('Feedback and states', 'State')
export const FEEDBACK: Piece[] = [
  fb('StateInlineAlert', 'four kinds of notice', 'A notice with an icon, a title and a sentence, in information, success, warning or error, that can be closed.', '<div className="space-y-3"><StateInlineAlert kind="info" title="Heads up" text="Reminders go out at 6 pm." /><StateInlineAlert kind="success" title="Saved" text="Your price list is live." /><StateInlineAlert kind="warn" title="Check this" text="Two bookings overlap on Saturday." /><StateInlineAlert kind="error" title="Not sent" text="The message could not be delivered." /></div>', String.raw`
export function StateInlineAlert({ kind = 'info', title, text, closable = true }: { kind?: 'info' | 'success' | 'warn' | 'error'; title?: string; text?: string; closable?: boolean }) {
  const [shown, setShown] = useState(true)
  if (!shown) return null
  const I = { info: IcInfo, success: IcCheckCircle2, warn: IcAlertTriangle, error: IcXCircle }[kind]
  const tone = { info: 'border-border bg-muted/50 text-foreground', success: 'border-primary/40 bg-primary/5 text-foreground', warn: 'border-foreground/30 bg-muted text-foreground', error: 'border-destructive/40 bg-destructive/5 text-foreground' }[kind]
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-3 rounded-xl border p-4', tone)}>
      <I className={cn('mt-0.5 h-5 w-5 shrink-0', kind === 'error' ? 'text-destructive' : kind === 'success' ? 'text-primary' : 'text-foreground')} aria-hidden="true" />
      <div className="flex-1 text-sm">{title && <p className="font-medium">{title}</p>}{text && <p className="text-muted-foreground">{text}</p>}</div>
      {closable && <button type="button" aria-label="Close" onClick={() => setShown(false)} className="-m-1 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground FOCUS"><IcX className="h-4 w-4" aria-hidden="true" /></button>}
    </div>
  )
}`, 4),
  fb('StateTopBanner', 'full-width banner with a button', 'A banner across the top for something to do soon, with one button and a close.', '<StateTopBanner text="Verify your email to keep taking bookings." action="Verify now" />', String.raw`
export function StateTopBanner({ text = 'Verify your email to keep taking bookings.', action = 'Verify now', href = '#verify' }: { text?: string; action?: string; href?: string }) {
  const [shown, setShown] = useState(true)
  if (!shown) return null
  return (
    <div role="region" aria-label="Notice" className="flex items-center gap-4 rounded-xl bg-foreground px-4 py-3 text-sm text-background"><IcMail className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" /><p className="flex-1">{text}</p><a href={href} className="shrink-0 rounded-md bg-background px-3 py-1 text-sm font-medium text-foreground transition-opacity hover:opacity-90 FOCUS">{action}</a><button type="button" aria-label="Close" onClick={() => setShown(false)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-background/15 FOCUS"><IcX className="h-4 w-4" aria-hidden="true" /></button></div>
  )
}`, 4),
  fb('StateEmptyFirstSteps', 'empty, with three ways to start', 'What shows when there is nothing yet: a line, then three small ways to begin.', '<StateEmptyFirstSteps title="No customers yet" text="Add your first one, or bring them in from a sheet." steps={[{ label: "Add a customer", hint: "Type their name and number" }, { label: "Import from a sheet", hint: "CSV or Excel" }, { label: "Share your booking link", hint: "Let them add themselves" }]} />', String.raw`
export function StateEmptyFirstSteps({ title = 'No customers yet', text, steps = [] }: { title?: string; text?: string; steps?: { label: string; hint?: string; href?: string }[] }) {
  return (
    <div className="rounded-2xl border border-dashed border-foreground/30 p-8 text-center md:p-12"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground"><IcInbox className="h-6 w-6" aria-hidden="true" /></span><h3 className="mt-4 font-display text-2xl text-foreground">{title}</h3>{text && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      <ul className="mx-auto mt-8 grid max-w-2xl gap-3 sm:grid-cols-3">{steps.map((s, i) => <li key={s.label}><a href={s.href ?? '#'} className="flex h-full flex-col rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-foreground FOCUS"><span className="font-mono text-xs text-muted-foreground">{i + 1}</span><span className="mt-2 text-sm font-medium text-foreground">{s.label}</span><span className="mt-1 text-xs text-muted-foreground">{s.hint}</span></a></li>)}</ul></div>
  )
}`, 5),
  fb('StateErrorPage', 'something went wrong page', 'A calm page for an error with the code, one sentence and two ways out.', '<StateErrorPage code="404" title="We cannot find that page" text="It may have moved, or the address has a typo." />', String.raw`
export function StateErrorPage({ code = '404', title = 'We cannot find that page', text = 'It may have moved, or the address has a typo.', primary = { label: 'Go home', href: '/' }, secondary = { label: 'Tell us about it', href: '#contact' } }: { code?: string; title?: string; text?: string; primary?: { label: string; href: string }; secondary?: { label: string; href: string } }) {
  return (
    <div className="px-5 py-16 text-center md:py-24"><p className="font-display text-[clamp(5rem,16vw,11rem)] leading-none tracking-tight text-muted-foreground/40">{code}</p><h1 className="mt-2 font-display text-3xl text-foreground md:text-4xl">{title}</h1><p className="mx-auto mt-3 max-w-md text-base text-muted-foreground">{text}</p><div className="mt-8 flex flex-wrap justify-center gap-3"><a href={primary.href} className="inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">{primary.label}</a><a href={secondary.href} className="inline-flex h-11 items-center rounded-lg border border-border px-6 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{secondary.label}</a></div></div>
  )
}`, 5),
  fb('StateOfflineBar', 'a bar when the connection drops', 'A bar that appears by itself when the connection is lost and goes when it is back.', '<StateOfflineBar />', String.raw`
export function StateOfflineBar({ text = 'You are offline. Changes will be saved when you are back.' }: { text?: string }) {
  const [off, setOff] = useState(typeof navigator !== 'undefined' && navigator.onLine === false)
  useEffect(() => { const a = () => setOff(true), b = () => setOff(false); window.addEventListener('offline', a); window.addEventListener('online', b); return () => { window.removeEventListener('offline', a); window.removeEventListener('online', b) } }, [])
  if (!off) return <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">Connected. Turn off your network to see this bar appear at the top of the page, and turn it back on to watch it go away.</p>
  return <div role="status" className="flex items-center gap-3 rounded-xl bg-destructive px-4 py-3 text-sm text-destructive-foreground"><IcWifi className="h-4 w-4 shrink-0" aria-hidden="true" />{text}<button type="button" onClick={() => setOff(!navigator.onLine)} className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-background/20 px-2.5 py-1 transition-colors hover:bg-background/30 FOCUS"><IcRefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Try again</button></div>
}`, 4),
  fb('StateSuccessCheck', 'a tick that draws itself', 'A circle and a tick that draw themselves, with a message and a next step.', '<StateSuccessCheck title="Booking confirmed" text="We have sent the details to your phone." action="See my booking" />', String.raw`
export function StateSuccessCheck({ title = 'Booking confirmed', text, action, href = '#' }: { title?: string; text?: string; action?: string; href?: string }) {
  return (
    <div className="px-5 py-12 text-center"><svg viewBox="0 0 80 80" className="mx-auto h-20 w-20" aria-hidden="true"><motion.circle cx="40" cy="40" r="34" fill="none" strokeWidth="4" className="stroke-primary" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6 }} /><motion.path d="M25 41 l10 10 l21 -22" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.5 }} /></svg>
      <h2 className="mt-6 font-display text-3xl text-foreground">{title}</h2>{text && <p className="mx-auto mt-2 max-w-sm text-base text-muted-foreground">{text}</p>}{action && <a href={href} className="mt-8 inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">{action}</a>}</div>
  )
}`, 5),
  fb('StateUndoSnack', 'deleted, with an undo that runs out', 'A small message after deleting, with Undo and a thin bar that shows how long you have.', '<StateUndoSnack text="Booking deleted" seconds={6} />', String.raw`
export function StateUndoSnack({ text = 'Booking deleted', seconds = 6, onUndo, onGone }: { text?: string; seconds?: number; onUndo?: () => void; onGone?: () => void }) {
  const [shown, setShown] = useState(true)
  useEffect(() => { const t = setTimeout(() => { setShown(false); onGone?.() }, seconds * 1000); return () => clearTimeout(t) }, [seconds])
  if (!shown) return <button type="button" onClick={() => setShown(true)} className="text-sm text-muted-foreground underline underline-offset-4 FOCUS">Show the message again</button>
  return (
    <div role="status" className="relative max-w-sm overflow-hidden rounded-xl bg-foreground text-background shadow-lg"><div className="flex items-center gap-4 px-4 py-3 text-sm"><span className="flex-1">{text}</span><button type="button" onClick={() => { setShown(false); onUndo?.() }} className="rounded-md px-2 py-1 font-medium underline underline-offset-4 transition-colors hover:bg-background/15 FOCUS">Undo</button></div><motion.span aria-hidden="true" className="absolute bottom-0 left-0 h-0.5 bg-background/70" initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: seconds, ease: 'linear' }} /></div>
  )
}`, 5),
  fb('StateConfirmInline', 'delete that asks in place', 'A delete button that turns into Sure? Yes or No right where it is, with no pop-up.', '<StateConfirmInline label="Delete customer" />', String.raw`
export function StateConfirmInline({ label = 'Delete customer', onConfirm }: { label?: string; onConfirm?: () => void }) {
  const [ask, setAsk] = useState(false)
  const [gone, setGone] = useState(false)
  if (gone) return <span className="text-sm text-muted-foreground">Deleted.</span>
  return ask
    ? <span role="alertdialog" aria-label="Confirm" className="inline-flex items-center gap-2 text-sm text-foreground">Sure?<button type="button" autoFocus onClick={() => { setGone(true); onConfirm?.() }} className="h-9 rounded-lg bg-destructive px-3 font-medium text-destructive-foreground FOCUS">Yes, delete</button><button type="button" onClick={() => setAsk(false)} className="h-9 rounded-lg border border-border px-3 transition-colors hover:bg-muted FOCUS">No</button></span>
    : <button type="button" onClick={() => setAsk(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm text-destructive transition-colors hover:bg-destructive/10 FOCUS"><IcTrash2 className="h-4 w-4" aria-hidden="true" />{label}</button>
}`, 4),
  fb('StateNoResults', 'nothing found, with ideas', 'What shows when a search finds nothing: the word searched, a tip and a few things to try.', '<StateNoResults query="gear cabel" suggestions={["gear cable", "brake cable", "chain"]} />', String.raw`
export function StateNoResults({ query = 'gear cabel', suggestions = [], onPick }: { query?: string; suggestions?: string[]; onPick?: (s: string) => void }) {
  return (
    <div className="px-5 py-12 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><IcSearch className="h-6 w-6" aria-hidden="true" /></span><h3 className="mt-4 text-lg font-medium text-foreground">Nothing for &ldquo;{query}&rdquo;</h3><p className="mt-1 text-sm text-muted-foreground">Check the spelling, or try a shorter word.</p>{suggestions.length > 0 && <div className="mt-5 flex flex-wrap justify-center gap-2"><span className="text-sm text-muted-foreground">Did you mean</span>{suggestions.map(s => <button key={s} type="button" onClick={() => onPick?.(s)} className="rounded-full border border-border px-3 py-1 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{s}</button>)}</div>}</div>
  )
}`, 4),
  fb('StateNoAccess', 'you cannot open this', 'A lock and a short note for a page the person is not allowed into, with a way to ask.', '<StateNoAccess title="You need access to see this" text="Ask the owner to add you to the team." action="Ask for access" />', String.raw`
export function StateNoAccess({ title = 'You need access to see this', text = 'Ask the owner to add you to the team.', action = 'Ask for access', onAsk }: { title?: string; text?: string; action?: string; onAsk?: () => void }) {
  const [sent, setSent] = useState(false)
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-8 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground"><IcLock className="h-6 w-6" aria-hidden="true" /></span><h3 className="mt-4 font-display text-2xl text-foreground">{title}</h3><p className="mt-2 text-sm text-muted-foreground">{text}</p><button type="button" disabled={sent} onClick={() => { setSent(true); onAsk?.() }} className="mt-6 inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 FOCUS">{sent ? 'Request sent' : action}</button></div>
  )
}`, 4),
  fb('StateMaintenance', 'back soon, with a countdown', 'A message for planned work with the time it should end and a count of what is left.', '<StateMaintenance title="Back soon" text="We are making things faster." minutes={25} />', String.raw`
export function StateMaintenance({ title = 'Back soon', text = 'We are making things faster.', minutes = 25 }: { title?: string; text?: string; minutes?: number }) {
  const [left, setLeft] = useState(minutes * 60)
  useEffect(() => { const t = setInterval(() => setLeft(s => Math.max(0, s - 1)), 1000); return () => clearInterval(t) }, [])
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <div className="px-5 py-14 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground"><IcClock className="h-6 w-6" aria-hidden="true" /></span><h1 className="mt-5 font-display text-4xl text-foreground">{title}</h1><p className="mt-2 text-base text-muted-foreground">{text}</p><p className="mt-8 font-mono text-5xl tabular-nums text-foreground" aria-live="off">{two(Math.floor(left / 60))}:{two(left % 60)}</p><p className="mt-2 text-sm text-muted-foreground">until we are back</p></div>
  )
}`, 5),
  fb('StateCoachTip', 'a tip pointing at a button', 'A small bubble with an arrow that points at what to press first, with a Got it button.', '<StateCoachTip target="Add your first booking" tip="Press here, pick a customer and a time. It takes ten seconds." />', String.raw`
export function StateCoachTip({ target = 'Add your first booking', tip = 'Press here, pick a customer and a time. It takes ten seconds.', onDone }: { target?: string; tip?: string; onDone?: () => void }) {
  const [shown, setShown] = useState(true)
  return (
    <div className="relative inline-block"><button type="button" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground FOCUS"><IcPlus className="h-4 w-4" aria-hidden="true" />{target}</button>
      {shown && <div role="dialog" aria-label="Tip" className="absolute left-1/2 top-full z-10 mt-3 w-64 -translate-x-1/2 rounded-xl bg-foreground p-4 text-sm text-background shadow-lg"><span aria-hidden="true" className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-foreground" /><p>{tip}</p><button type="button" onClick={() => { setShown(false); onDone?.() }} className="mt-3 rounded-md bg-background px-3 py-1 text-xs font-medium text-foreground transition-opacity hover:opacity-90 FOCUS">Got it</button></div>}</div>
  )
}`, 5),
  fb('StateUnsavedBar', 'you have unsaved changes', 'A bar that slides up when something is changed, with Discard and Save.', '<StateUnsavedBar />', String.raw`
export function StateUnsavedBar({ onSave, onDiscard }: { onSave?: () => void; onDiscard?: () => void }) {
  const [dirty, setDirty] = useState(true)
  return (
    <div className="space-y-4"><button type="button" onClick={() => setDirty(true)} className="rounded-lg border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">Change something</button>
      <AnimatePresence>{dirty && <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} role="status" className="flex items-center gap-4 rounded-xl bg-foreground px-4 py-3 text-sm text-background shadow-lg"><span className="flex-1">You have unsaved changes.</span><button type="button" onClick={() => { setDirty(false); onDiscard?.() }} className="rounded-md px-3 py-1.5 transition-colors hover:bg-background/15 FOCUS">Discard</button><button type="button" onClick={() => { setDirty(false); onSave?.() }} className="rounded-md bg-background px-3 py-1.5 font-medium text-foreground transition-opacity hover:opacity-90 FOCUS">Save</button></motion.div>}</AnimatePresence></div>
  )
}`, 5),
  fb('StateLoadingOverlay', 'dim the content while it works', 'A soft cover over a card with a spinner and a message, while something is being done.', '<StateLoadingOverlay text="Sending your reminders..."><div className="space-y-2 p-6"><p className="font-medium text-foreground">Tomorrow\'s bookings</p><p className="text-sm text-muted-foreground">12 customers will get a text.</p></div></StateLoadingOverlay>', String.raw`
export function StateLoadingOverlay({ text = 'Sending your reminders...', children }: { text?: string; children?: React.ReactNode }) {
  const [busy, setBusy] = useState(true)
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-card"><div aria-hidden={busy}>{children}</div><div className="border-t border-border p-4"><button type="button" onClick={() => setBusy(!busy)} className="rounded-lg border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{busy ? 'Stop' : 'Start again'}</button></div>
      {busy && <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/80"><span className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-foreground" aria-hidden="true" /><p className="text-sm text-foreground">{text}</p></div>}</div>
  )
}`, 4),
]
