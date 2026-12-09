import { piece, PRODUCT, type Piece, type PieceCategory } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const pad = (inner: string) => `<div className="mx-auto max-w-3xl p-6">${inner}</div>`
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 5): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds: PRODUCT, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))

const d = mk('Dashboard', 'Dashboard')
export const DASHBOARD: Piece[] = [
  d('DashStatTrend', 'figure with change and trend line', 'A number, how it moved since last time, and a small line of the recent days.', '<div className="grid gap-4 sm:grid-cols-2"><DashStatTrend label="Orders today" value="184" delta={12.4} series={[4, 6, 5, 8, 7, 11, 10]} /><DashStatTrend label="Refunds" value="3" delta={-25} series={[5, 4, 4, 3, 2, 3, 3]} /></div>', String.raw`
export function DashStatTrend({ label = 'Orders today', value = '184', delta = 12.4, series = [] }: { label?: string; value?: string; delta?: number; series?: number[] }) {
  const m = Math.max(1, ...series)
  const p = series.map((v, i) => (i ? 'L' : 'M') + (i * 100) / Math.max(1, series.length - 1) + ' ' + (28 - (v / m) * 26)).join(' ')
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-4">
        <div><p className="font-display text-4xl tabular-nums text-foreground">{value}</p><p className={cn('mt-1 inline-flex items-center gap-1 text-sm tabular-nums', delta >= 0 ? 'text-primary' : 'text-destructive')}>{delta >= 0 ? <IcTrendingUp className="h-4 w-4" aria-hidden="true" /> : <IcTrendingDown className="h-4 w-4" aria-hidden="true" />}{Math.abs(delta)}% <span className="text-muted-foreground">since yesterday</span></p></div>
        <svg viewBox="0 0 100 30" className="h-10 w-24 shrink-0" aria-hidden="true"><path d={p} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" /></svg>
      </div>
    </div>
  )
}`),
  d('DashStatGoal', 'figure with progress to a goal', 'A number with a bar showing how far it is towards the target for the month.', '<DashStatGoal label="Sales this month" value={412000} goal={600000} />', String.raw`
export function DashStatGoal({ label = 'Sales this month', value = 412000, goal = 600000, prefix = 'Rs ' }: { label?: string; value?: number; goal?: number; prefix?: string }) {
  const share = Math.min(100, Math.round((value / Math.max(1, goal)) * 100))
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-baseline justify-between"><p className="text-sm text-muted-foreground">{label}</p><p className="text-sm tabular-nums text-foreground">{share}%</p></div>
      <p className="mt-2 font-display text-4xl tabular-nums text-foreground">{prefix}{value.toLocaleString()}</p>
      <div role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100} className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: share + '%' }} /></div>
      <p className="mt-2 text-xs text-muted-foreground">Goal {prefix}{goal.toLocaleString()}. {prefix}{Math.max(0, goal - value).toLocaleString()} to go.</p>
    </div>
  )
}`),
  d('DashKpiStrip', 'four figures in one strip', 'Four key figures side by side in one bordered strip, each with its small label.', '<DashKpiStrip items={[{ label: "Revenue", value: "Rs 4.2L", delta: 8 }, { label: "Orders", value: "1,284", delta: 3 }, { label: "Customers", value: "612", delta: 11 }, { label: "Returns", value: "1.8%", delta: -0.4 }]} />', String.raw`
export function DashKpiStrip({ items = [] }: { items?: { label: string; value: string; delta?: number }[] }) {
  return (
    <dl className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-4 md:divide-y-0">
      {items.map(i => <div key={i.label} className="p-5"><dt className="text-sm text-muted-foreground">{i.label}</dt><dd className="mt-1 font-display text-2xl tabular-nums text-foreground">{i.value}</dd>{i.delta !== undefined && <dd className={cn('mt-1 text-xs tabular-nums', i.delta >= 0 ? 'text-primary' : 'text-destructive')}>{i.delta >= 0 ? '+' : ''}{i.delta}%</dd>}</div>)}
    </dl>
  )
}`, 4),
  d('DashWelcomeToday', 'greeting with what is on today', 'A hello with the date, a sentence about today and two quick actions.', '<DashWelcomeToday name="Asha" summary="You have 6 bookings and 2 unpaid invoices today." actions={[{ label: "New booking", href: "#" }, { label: "Send reminders", href: "#" }]} />', String.raw`
export function DashWelcomeToday({ name = 'Asha', summary = 'You have 6 bookings and 2 unpaid invoices today.', actions = [] }: { name?: string; summary?: string; actions?: { label: string; href: string }[] }) {
  const now = new Date()
  const hello = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening'
  return (
    <div className="rounded-2xl border border-border bg-card p-6 md:p-8">
      <p className="font-mono text-xs text-muted-foreground">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h2 className="mt-3 font-display text-3xl text-foreground md:text-4xl">{hello}, {name}</h2>
      <p className="mt-2 text-base text-muted-foreground">{summary}</p>
      <div className="mt-6 flex flex-wrap gap-3">{actions.map((a, i) => <a key={a.label} href={a.href} className={cn('inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors FOCUS', i === 0 ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'border border-border text-foreground hover:bg-muted')}>{a.label}</a>)}</div>
    </div>
  )
}`, 5),
  d('DashActivityFeed', 'who did what, newest first', 'A feed of what happened, with a small icon, the line, and how long ago.', '<DashActivityFeed items={[{ text: "Meera paid invoice #1042", when: "2 min ago", kind: "money" }, { text: "New booking for Saturday, 4 pm", when: "18 min ago", kind: "calendar" }, { text: "Kabir left a 5 star review", when: "1 hour ago", kind: "star" }, { text: "Stock of chain oil is low", when: "3 hours ago", kind: "alert" }]} />', String.raw`
export function DashActivityFeed({ title = 'Recent activity', items = [] }: { title?: string; items?: { text: string; when: string; kind?: string }[] }) {
  const icons: Record<string, React.ComponentType<{ className?: string }>> = { money: IcWallet, calendar: IcCalendar, star: IcStar, alert: IcAlertTriangle, user: IcUser, mail: IcMail }
  return (
    <section className="rounded-2xl border border-border bg-card">
      <h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">{title}</h3>
      <ul className="divide-y divide-border">{items.map((it, i) => { const I = icons[it.kind ?? 'user'] ?? IcUser; return <li key={i} className="flex items-start gap-3 px-5 py-4"><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"><I className="h-4 w-4" /></span><p className="flex-1 text-sm text-foreground">{it.text}</p><span className="shrink-0 text-xs text-muted-foreground">{it.when}</span></li> })}</ul>
    </section>
  )
}`, 5),
  d('DashAgendaToday', 'the day as a list of times', 'Today as a list of times down the side, with the next one marked.', '<DashAgendaToday items={[{ time: "09:30", title: "Anita, full service", note: "Bring the lock key" }, { time: "11:00", title: "Delivery from Gear House" }, { time: "14:30", title: "Rahul, custom build fitting" }, { time: "17:00", title: "Close and count the till" }]} />', String.raw`
export function DashAgendaToday({ title = 'Today', items = [], nowIndex }: { title?: string; items?: { time: string; title: string; note?: string }[]; nowIndex?: number }) {
  const next = nowIndex ?? 0
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-medium text-foreground">{title}</h3>
      <ol className="space-y-1">{items.map((it, i) => <li key={it.time + it.title} className={cn('grid grid-cols-[3.5rem_1fr] gap-3 rounded-xl px-3 py-3', i === next && 'bg-primary/10')}><span className="font-mono text-sm tabular-nums text-muted-foreground">{it.time}</span><span><span className={cn('block text-sm', i === next ? 'font-medium text-foreground' : 'text-foreground')}>{it.title}{i === next && <span className="ml-2 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">Next</span>}</span>{it.note && <span className="block text-xs text-muted-foreground">{it.note}</span>}</span></li>)}</ol>
    </section>
  )
}`, 5),
  d('DashNoticeList', 'things that need you', 'A short list of what needs attention, each marked urgent or not, with a button.', '<DashNoticeList items={[{ level: "urgent", text: "3 invoices are 14 days overdue", action: "Send reminders" }, { level: "soon", text: "Licence renewal is due next week", action: "Open" }, { level: "info", text: "Your weekly summary is ready", action: "Read" }]} />', String.raw`
export function DashNoticeList({ title = 'Needs your attention', items = [] }: { title?: string; items?: { level?: 'urgent' | 'soon' | 'info'; text: string; action?: string; href?: string }[] }) {
  const mark = { urgent: 'bg-destructive', soon: 'bg-foreground', info: 'bg-muted-foreground' }
  return (
    <section className="rounded-2xl border border-border bg-card">
      <h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">{title}</h3>
      <ul className="divide-y divide-border">{items.map((it, i) => <li key={i} className="flex items-center gap-4 px-5 py-4"><span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', mark[it.level ?? 'info'])} /><p className="flex-1 text-sm text-foreground"><span className="sr-only">{it.level ?? 'info'}: </span>{it.text}</p>{it.action && <a href={it.href ?? '#'} className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{it.action}</a>}</li>)}</ul>
    </section>
  )
}`, 5),
  d('DashQuickActions', 'a grid of common jobs', 'Large buttons for the jobs done most, each with an icon and one line.', '<DashQuickActions items={[{ icon: "plus", label: "New booking", hint: "Add a customer visit" }, { icon: "receipt", label: "Send an invoice", hint: "Bill for finished work" }, { icon: "users", label: "Add a customer", hint: "Save their details" }, { icon: "download", label: "Export the month", hint: "A file for your accountant" }]} />', String.raw`
export function DashQuickActions({ items = [] }: { items?: { icon?: string; label: string; hint?: string; href?: string }[] }) {
  const icons: Record<string, React.ComponentType<{ className?: string }>> = { plus: IcPlus, receipt: IcReceipt, users: IcUsers, download: IcDownload, mail: IcMail, calendar: IcCalendar }
  return (
    <div className="grid gap-3 sm:grid-cols-2">{items.map(it => { const I = icons[it.icon ?? 'plus'] ?? IcPlus; return <a key={it.label} href={it.href ?? '#'} className="group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground FOCUS"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"><I className="h-5 w-5" /></span><span><span className="block text-sm font-medium text-foreground">{it.label}</span>{it.hint && <span className="block text-sm text-muted-foreground">{it.hint}</span>}</span></a> })}</div>
  )
}`, 5),
  d('DashRevenueSplit', 'total with where it came from', 'The total at the top and a line for each source with its share of it.', '<DashRevenueSplit total={428000} rows={[{ label: "Walk-in", value: 196000 }, { label: "Online orders", value: 142000 }, { label: "Phone", value: 64000 }, { label: "Corporate", value: 26000 }]} />', String.raw`
export function DashRevenueSplit({ title = 'Revenue this month', total = 428000, rows = [], prefix = 'Rs ' }: { title?: string; total?: number; rows?: { label: string; value: number }[]; prefix?: string }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="mt-1 font-display text-4xl tabular-nums text-foreground">{prefix}{total.toLocaleString()}</p>
      <ul className="mt-5 space-y-3">{rows.map(r => <li key={r.label} className="text-sm"><div className="flex justify-between"><span className="text-foreground">{r.label}</span><span className="tabular-nums text-muted-foreground">{prefix}{r.value.toLocaleString()} ({Math.round((r.value / Math.max(1, total)) * 100)}%)</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground" style={{ width: (r.value / Math.max(1, total)) * 100 + '%' }} /></div></li>)}</ul>
    </section>
  )
}`, 5),
  d('DashLatestOrders', 'the last few orders', 'The five most recent orders with the customer, amount and a status chip.', '<DashLatestOrders rows={[{ id: "1042", who: "Meera Iyer", amount: 1850, status: "Paid" }, { id: "1041", who: "Dev Patel", amount: 640, status: "Packed" }, { id: "1040", who: "Asha Rao", amount: 2200, status: "Waiting" }, { id: "1039", who: "Kabir Shah", amount: 980, status: "Paid" }]} />', String.raw`
export function DashLatestOrders({ title = 'Latest orders', rows = [], prefix = 'Rs ' }: { title?: string; rows?: { id: string; who: string; amount: number; status: string }[]; prefix?: string }) {
  const tone = (s: string) => /paid|done|sent/i.test(s) ? 'bg-primary/10 text-primary' : /wait|late|fail/i.test(s) ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-5 py-4"><h3 className="text-sm font-medium text-foreground">{title}</h3><a href="#orders" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline FOCUS">See all</a></div>
      <ul className="divide-y divide-border">{rows.slice(0, 5).map(r => <li key={r.id} className="grid grid-cols-[3.5rem_1fr_auto_5.5rem] items-center gap-3 px-5 py-3.5 text-sm"><span className="font-mono text-xs text-muted-foreground">#{r.id}</span><span className="truncate text-foreground">{r.who}</span><span className="tabular-nums text-foreground">{prefix}{r.amount.toLocaleString()}</span><span className={cn('justify-self-end rounded-md px-2 py-0.5 text-xs', tone(r.status))}>{r.status}</span></li>)}</ul>
    </section>
  )
}`, 5),
  d('DashUsageMeters', 'how much of the plan is used', 'Meters for storage, seats and messages against the plan, with an upgrade link.', '<DashUsageMeters plan="Growth" meters={[{ label: "Storage", used: 6.2, of: 10, unit: "GB" }, { label: "Team seats", used: 4, of: 5, unit: "" }, { label: "Messages", used: 940, of: 1000, unit: "" }]} />', String.raw`
export function DashUsageMeters({ plan = 'Growth', meters = [] }: { plan?: string; meters?: { label: string; used: number; of: number; unit?: string }[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between"><h3 className="text-sm font-medium text-foreground">Your plan: {plan}</h3><a href="#billing" className="text-sm text-primary underline-offset-4 hover:underline FOCUS">Upgrade</a></div>
      <ul className="mt-5 space-y-5">{meters.map(m => { const share = Math.min(100, (m.used / Math.max(1, m.of)) * 100); return <li key={m.label}><div className="mb-1.5 flex justify-between text-sm"><span className="text-foreground">{m.label}</span><span className="tabular-nums text-muted-foreground">{m.used} of {m.of} {m.unit}</span></div><div role="progressbar" aria-valuenow={Math.round(share)} aria-valuemin={0} aria-valuemax={100} aria-label={m.label} className="h-2 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', share >= 90 ? 'bg-destructive' : 'bg-primary')} style={{ width: share + '%' }} /></div></li> })}</ul>
    </section>
  )
}`, 5),
  d('DashTeamNow', 'who is in and who is out', 'Team members with a dot for in, away or off, and what each is doing now.', '<DashTeamNow people={[{ name: "Asha Rao", doing: "At the counter", state: "in" }, { name: "Dev Patel", doing: "Delivering to Baner", state: "in" }, { name: "Meera Iyer", doing: "Back at 2 pm", state: "away" }, { name: "Om Verma", doing: "Day off", state: "off" }]} />', String.raw`
export function DashTeamNow({ title = 'Team right now', people = [] }: { title?: string; people?: { name: string; doing?: string; state?: 'in' | 'away' | 'off' }[] }) {
  const dot = { in: 'bg-primary', away: 'bg-muted-foreground', off: 'bg-border' }
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h3 className="mb-4 text-sm font-medium text-foreground">{title}</h3>
      <ul className="space-y-3">{people.map(p => <li key={p.name} className="flex items-center gap-3"><span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(p.name)}<span aria-hidden="true" className={cn('absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card', dot[p.state ?? 'in'])} /></span><span className="text-sm"><span className="block text-foreground">{p.name}</span><span className="block text-muted-foreground">{p.doing}<span className="sr-only"> ({p.state ?? 'in'})</span></span></span></li>)}</ul>
    </section>
  )
}`, 5),
  d('DashDueChecklist', 'jobs due, tick them off', 'A checklist with due dates; ticking a job crosses it out and counts what is left.', '<DashDueChecklist items={[{ text: "Order chain lubricant", due: "Today" }, { text: "Call Mr Joshi about the quote", due: "Today" }, { text: "Update the price list", due: "Friday" }, { text: "Renew shop licence", due: "Next week" }]} />', String.raw`
export function DashDueChecklist({ title = 'Due soon', items = [] }: { title?: string; items?: { text: string; due: string }[] }) {
  const [done, setDone] = useState<string[]>([])
  const left = items.filter(i => !done.includes(i.text)).length
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="mb-3 flex items-baseline justify-between"><h3 className="text-sm font-medium text-foreground">{title}</h3><span className="text-xs tabular-nums text-muted-foreground">{left} left</span></div>
      <ul>{items.map(it => { const on = done.includes(it.text); return <li key={it.text}><label className="flex cursor-pointer items-center gap-3 border-t border-border py-3 first:border-t-0"><input type="checkbox" checked={on} onChange={() => setDone(d => on ? d.filter(x => x !== it.text) : [...d, it.text])} className="h-4 w-4 accent-primary" /><span className={cn('flex-1 text-sm', on ? 'text-muted-foreground line-through' : 'text-foreground')}>{it.text}</span><span className="text-xs text-muted-foreground">{it.due}</span></label></li> })}</ul>
    </section>
  )
}`, 5),
  d('DashInboxPreview', 'newest messages at a glance', 'The latest few messages with a sender, a line of the text and an unread dot.', '<DashInboxPreview items={[{ from: "Anita Deshmukh", line: "Can I move Saturday to Sunday morning?", when: "9:42", unread: true }, { from: "Gear House", line: "Your order has shipped. Tracking inside.", when: "Yesterday" }, { from: "Rahul Mehta", line: "Thanks, the bike runs perfectly now.", when: "Mon" }]} />', String.raw`
export function DashInboxPreview({ title = 'Messages', items = [] }: { title?: string; items?: { from: string; line: string; when: string; unread?: boolean }[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-5 py-4"><h3 className="text-sm font-medium text-foreground">{title}</h3><span className="text-xs text-muted-foreground">{items.filter(i => i.unread).length} unread</span></div>
      <ul className="divide-y divide-border">{items.map(it => <li key={it.from + it.when}><a href="#inbox" className="grid grid-cols-[0.75rem_1fr_auto] items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50 FOCUS"><span aria-label={it.unread ? 'Unread' : undefined} className={cn('h-2 w-2 rounded-full', it.unread ? 'bg-primary' : 'bg-transparent')} /><span className="min-w-0 text-sm"><span className={cn('block truncate', it.unread ? 'font-medium text-foreground' : 'text-foreground')}>{it.from}</span><span className="block truncate text-muted-foreground">{it.line}</span></span><span className="text-xs text-muted-foreground">{it.when}</span></a></li>)}</ul>
    </section>
  )
}`, 5),
]
