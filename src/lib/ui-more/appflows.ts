import { piece, PRODUCT, type Piece, type PieceCategory } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const pad = (inner: string) => `<div className="mx-auto max-w-3xl p-6">${inner}</div>`
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 5): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds: PRODUCT, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))
const BTN = 'inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS'
const OUT = 'inline-flex h-10 items-center justify-center rounded-lg border border-border px-4 text-sm text-foreground transition-colors hover:bg-muted FOCUS'
const FIELD = 'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS'

const o = mk('Onboarding', 'Setup')
export const ONBOARDING: Piece[] = [
  o('SetupChecklistRing', 'a checklist with a progress ring', 'The steps to finish setting up, a ring that fills as they are done and a button on the next one.', '<SetupChecklistRing steps={[{ label: "Add your business name", done: true }, { label: "Set opening hours", done: true }, { label: "Add your first service" }, { label: "Connect payments" }, { label: "Share your booking link" }]} />', String.raw`
export function SetupChecklistRing({ title = 'Finish setting up', steps = [] }: { title?: string; steps?: { label: string; done?: boolean }[] }) {
  const [done, setDone] = useState<string[]>(steps.filter(s => s.done).map(s => s.label))
  const share = steps.length ? done.length / steps.length : 0
  const r = 26, c = 2 * Math.PI * r
  const next = steps.find(s => !done.includes(s.label))
  return (
    <section className="rounded-2xl border border-border bg-card p-6"><div className="flex items-center gap-5"><svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0 -rotate-90" aria-hidden="true"><circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-muted" /><circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - share)} className="stroke-primary transition-[stroke-dashoffset] duration-500" /></svg><div><h3 className="font-display text-2xl text-foreground">{title}</h3><p className="text-sm text-muted-foreground">{done.length} of {steps.length} done</p></div></div>
      <ul className="mt-5 divide-y divide-border">{steps.map(s => { const on = done.includes(s.label); return <li key={s.label}><button type="button" onClick={() => setDone(d => on ? d.filter(x => x !== s.label) : [...d, s.label])} className="flex w-full items-center gap-3 py-3 text-left FOCUS"><span className={cn('flex h-5 w-5 items-center justify-center rounded-full border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{on && <IcCheck className="h-3 w-3" aria-hidden="true" />}</span><span className={cn('flex-1 text-sm', on ? 'text-muted-foreground line-through' : 'text-foreground')}>{s.label}</span></button></li> })}</ul>
      {next && <a href="#next" className="${BTN} mt-4">Next: {next.label}</a>}</section>
  )
}`),
  o('SetupPickGoals', 'choose what you want to do', 'Cards for the things a person might want, several can be chosen, with a Continue that counts them.', '<SetupPickGoals goals={[{ label: "Take bookings", hint: "Appointments and visits" }, { label: "Sell products", hint: "A small online shop" }, { label: "Send invoices", hint: "Bills and reminders" }, { label: "Keep customer records", hint: "Names, notes, history" }]} />', String.raw`
export function SetupPickGoals({ title = 'What do you want to do first?', goals = [], onContinue }: { title?: string; goals?: { label: string; hint?: string }[]; onContinue?: (g: string[]) => void }) {
  const [on, setOn] = useState<string[]>([])
  return (
    <section><h3 className="font-display text-3xl text-foreground">{title}</h3><p className="mt-1 text-sm text-muted-foreground">Pick as many as you like. You can change this later.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">{goals.map(g => { const sel = on.includes(g.label); return <button key={g.label} type="button" aria-pressed={sel} onClick={() => setOn(x => sel ? x.filter(y => y !== g.label) : [...x, g.label])} className={cn('flex items-start gap-3 rounded-xl border p-4 text-left transition-colors FOCUS', sel ? 'border-primary bg-primary/5' : 'border-border hover:border-foreground/50')}><span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border', sel ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{sel && <IcCheck className="h-3 w-3" aria-hidden="true" />}</span><span><span className="block text-sm font-medium text-foreground">{g.label}</span><span className="block text-sm text-muted-foreground">{g.hint}</span></span></button> })}</div>
      <button type="button" disabled={!on.length} onClick={() => onContinue?.(on)} className="${BTN} mt-6 disabled:opacity-50">Continue{on.length ? ' with ' + on.length : ''}</button></section>
  )
}`),
  o('SetupAboutYou', 'a short form about the business', 'A name, a type of business from a list and a size chosen from chips, then Next.', '<SetupAboutYou types={["Salon", "Cafe", "Clinic", "Shop", "Tuition", "Other"]} />', String.raw`
export function SetupAboutYou({ types = [], sizes = ['Just me', '2 to 5', '6 to 20', 'More than 20'], onNext }: { types?: string[]; sizes?: string[]; onNext?: (v: { name: string; type: string; size: string }) => void }) {
  const [name, setName] = useState(''); const [type, setType] = useState(types[0] ?? ''); const [size, setSize] = useState(sizes[0])
  return (
    <form onSubmit={e => { e.preventDefault(); onNext?.({ name, type, size }) }} className="space-y-5 text-sm text-foreground"><h3 className="font-display text-3xl">Tell us about your business</h3>
      <label className="block">Business name<input value={name} onChange={e => setName(e.target.value)} required placeholder="Spoke and Chain" className="${FIELD} mt-1.5" /></label>
      <label className="block">What kind of business?<select value={type} onChange={e => setType(e.target.value)} className="${FIELD} mt-1.5">{types.map(t => <option key={t}>{t}</option>)}</select></label>
      <fieldset><legend className="mb-1.5">How many people work there?</legend><div className="flex flex-wrap gap-2">{sizes.map(s => <button key={s} type="button" aria-pressed={s === size} onClick={() => setSize(s)} className={cn('h-9 rounded-full border px-4 text-sm transition-colors FOCUS', s === size ? 'border-foreground bg-foreground text-background' : 'border-border hover:bg-muted')}>{s}</button>)}</div></fieldset>
      <button type="submit" className="${BTN}">Next</button></form>
  )
}`),
  o('SetupTourSteps', 'a short tour, one tip at a time', 'A card that walks through four tips, one at a time, with dots, Next and Skip.', '<SetupTourSteps tips={[{ title: "Your day at a glance", text: "Bookings and money for today are on this page." }, { title: "Add a booking", text: "Use the plus button at the top right." }, { title: "Send a reminder", text: "Open any booking and press Remind." }, { title: "Get help", text: "The question mark is always there." }]} />', String.raw`
export function SetupTourSteps({ tips = [], onDone }: { tips?: { title: string; text: string }[]; onDone?: () => void }) {
  const [i, setI] = useState(0)
  const [gone, setGone] = useState(false)
  if (gone) return <p className="text-sm text-muted-foreground">Tour finished.</p>
  const t = tips[i]
  const last = i === tips.length - 1
  return (
    <div role="dialog" aria-label="Quick tour" className="max-w-sm rounded-2xl border border-border bg-card p-6 shadow-md"><p className="font-mono text-xs text-muted-foreground">Tip {i + 1} of {tips.length}</p><h3 className="mt-2 font-display text-2xl text-foreground">{t?.title}</h3><p className="mt-2 text-sm text-muted-foreground">{t?.text}</p>
      <div className="mt-6 flex items-center justify-between"><span className="flex gap-1.5" aria-hidden="true">{tips.map((_, k) => <span key={k} className={cn('h-1.5 rounded-full transition-all', k === i ? 'w-5 bg-primary' : 'w-1.5 bg-border')} />)}</span><span className="flex gap-2"><button type="button" onClick={() => { setGone(true); onDone?.() }} className="px-2 text-sm text-muted-foreground hover:text-foreground FOCUS">Skip</button><button type="button" onClick={() => last ? (setGone(true), onDone?.()) : setI(i + 1)} className="${BTN}">{last ? 'Finish' : 'Next'}</button></span></div></div>
  )
}`),
  o('SetupInviteTeam', 'invite people by email', 'Email boxes with a role for each, a way to add another, and a Send invites button that counts them.', '<SetupInviteTeam roles={["Admin", "Staff", "View only"]} />', String.raw`
export function SetupInviteTeam({ roles = ['Admin', 'Staff', 'View only'], onSend }: { roles?: string[]; onSend?: (rows: { email: string; role: string }[]) => void }) {
  const [rows, setRows] = useState([{ email: '', role: roles[1] ?? roles[0] }, { email: '', role: roles[1] ?? roles[0] }])
  const set = (i: number, k: 'email' | 'role', v: string) => setRows(r => r.map((x, j) => j === i ? { ...x, [k]: v } : x))
  const filled = rows.filter(r => /.+@.+\..+/.test(r.email))
  return (
    <section className="space-y-4"><h3 className="font-display text-3xl text-foreground">Invite your team</h3>
      {rows.map((r, i) => <div key={i} className="flex gap-2"><input type="email" aria-label={'Email ' + (i + 1)} value={r.email} onChange={e => set(i, 'email', e.target.value)} placeholder="name@yourbusiness.in" className="${FIELD}" /><select aria-label={'Role ' + (i + 1)} value={r.role} onChange={e => set(i, 'role', e.target.value)} className="h-11 rounded-lg border border-border bg-background px-2 text-sm text-foreground FOCUS">{roles.map(x => <option key={x}>{x}</option>)}</select></div>)}
      <button type="button" onClick={() => setRows(r => [...r, { email: '', role: roles[1] ?? roles[0] }])} className="inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4 FOCUS"><IcPlus className="h-4 w-4" aria-hidden="true" />Add another</button>
      <div><button type="button" disabled={!filled.length} onClick={() => onSend?.(filled)} className="${BTN} disabled:opacity-50">Send {filled.length || ''} invite{filled.length === 1 ? '' : 's'}</button></div></section>
  )
}`),
  o('SetupConnectApps', 'connect the tools you use', 'A list of tools, each with what it does and a Connect button that becomes Connected.', '<SetupConnectApps apps={[{ name: "Google Calendar", does: "Shows bookings on your calendar" }, { name: "WhatsApp", does: "Sends reminders to customers" }, { name: "Razorpay", does: "Takes card and UPI payments" }, { name: "Google Sheets", does: "Keeps a copy of every enquiry" }]} />', String.raw`
export function SetupConnectApps({ title = 'Connect your tools', apps = [], onConnect }: { title?: string; apps?: { name: string; does: string }[]; onConnect?: (n: string) => void }) {
  const [on, setOn] = useState<string[]>([])
  return (
    <section><h3 className="font-display text-3xl text-foreground">{title}</h3><ul className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">{apps.map(a => { const yes = on.includes(a.name); return <li key={a.name} className="flex items-center gap-4 px-5 py-4"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted font-display text-lg text-foreground">{a.name[0]}</span><div className="flex-1"><p className="text-sm font-medium text-foreground">{a.name}</p><p className="text-sm text-muted-foreground">{a.does}</p></div><button type="button" onClick={() => { setOn(x => yes ? x : [...x, a.name]); onConnect?.(a.name) }} className={cn('inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors FOCUS', yes ? 'bg-primary/10 text-primary' : 'border border-border text-foreground hover:bg-muted')}>{yes && <IcCheck className="h-4 w-4" aria-hidden="true" />}{yes ? 'Connected' : 'Connect'}</button></li> })}</ul></section>
  )
}`),
  o('SetupAllDone', 'ready, with what to do next', 'The last screen of setup: a tick, a sentence, and three things to do next.', '<SetupAllDone next={[{ label: "Add your first booking", href: "#" }, { label: "Share your link on WhatsApp", href: "#" }, { label: "Invite a teammate", href: "#" }]} />', String.raw`
export function SetupAllDone({ title = 'You are all set', text = 'Your page is live and ready for customers.', next = [] }: { title?: string; text?: string; next?: { label: string; href: string }[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-8 text-center md:p-12"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground"><IcCheck className="h-7 w-7" aria-hidden="true" /></span><h3 className="mt-5 font-display text-3xl text-foreground">{title}</h3><p className="mt-2 text-base text-muted-foreground">{text}</p><ul className="mx-auto mt-8 max-w-sm divide-y divide-border border-y border-border text-left">{next.map(n => <li key={n.label}><a href={n.href} className="group flex items-center justify-between py-3.5 text-sm text-foreground FOCUS">{n.label}<IcArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /></a></li>)}</ul></section>
  )
}`),
  o('SetupWelcomeBack', 'a welcome that remembers where you stopped', 'A card for someone who started setup and left: what is done, what is left and one button to carry on.', '<SetupWelcomeBack name="Asha" done={2} total={5} nextStep="Add your first service" />', String.raw`
export function SetupWelcomeBack({ name = 'Asha', done = 2, total = 5, nextStep = 'Add your first service', href = '#continue' }: { name?: string; done?: number; total?: number; nextStep?: string; href?: string }) {
  return (
    <section className="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-card p-6"><div className="min-w-0 flex-1"><h3 className="font-display text-2xl text-foreground">Welcome back, {name}</h3><p className="mt-1 text-sm text-muted-foreground">You have finished {done} of {total} steps. Next is {nextStep.toLowerCase()}.</p><div role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} className="mt-4 h-1.5 max-w-xs overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: (done / Math.max(1, total)) * 100 + '%' }} /></div></div><a href={href} className="${BTN}">Carry on</a></section>
  )
}`, 4),
]

const s = mk('Settings and billing', 'Settings')
export const SETTINGS: Piece[] = [
  s('SettingsPlanCard', 'current plan and renewal', 'The plan, its price, when it renews and buttons to change or cancel it.', '<SettingsPlanCard plan="Growth" price="1,499" renews="12 April" />', String.raw`
export function SettingsPlanCard({ plan = 'Growth', price = '1,499', renews = '12 April', currency = 'Rs ', perks = ['Three locations', 'Reminders by text', 'Weekly reports'] }: { plan?: string; price?: string; renews?: string; currency?: string; perks?: string[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm text-muted-foreground">Your plan</p><h3 className="mt-1 font-display text-3xl text-foreground">{plan}</h3><p className="mt-1 text-sm text-muted-foreground">{currency}{price} a month. Renews on {renews}.</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">Active</span></div><ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-foreground">{perks.map(p => <li key={p} className="flex items-center gap-2"><IcCheck className="h-4 w-4 text-primary" aria-hidden="true" />{p}</li>)}</ul><div className="mt-6 flex flex-wrap gap-3"><a href="#change" className="${BTN}">Change plan</a><a href="#cancel" className="${OUT}">Cancel plan</a></div></section>
  )
}`),
  s('SettingsInvoiceHistory', 'past invoices to download', 'A list of past bills with date, amount, a paid mark and a download link for each.', '<SettingsInvoiceHistory rows={[{ id: "INV-1042", date: "12 Mar 2026", amount: 1499, paid: true }, { id: "INV-0987", date: "12 Feb 2026", amount: 1499, paid: true }, { id: "INV-0931", date: "12 Jan 2026", amount: 1499, paid: true }]} />', String.raw`
export function SettingsInvoiceHistory({ title = 'Invoices', rows = [], currency = 'Rs ' }: { title?: string; rows?: { id: string; date: string; amount: number; paid?: boolean; href?: string }[]; currency?: string }) {
  return (
    <section className="rounded-2xl border border-border bg-card"><h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">{title}</h3><ul className="divide-y divide-border">{rows.map(r => <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3.5 text-sm sm:grid-cols-[8rem_1fr_6rem_5rem_auto]"><span className="font-mono text-xs text-muted-foreground">{r.id}</span><span className="hidden text-foreground sm:block">{r.date}</span><span className="hidden text-right tabular-nums text-foreground sm:block">{currency}{r.amount.toLocaleString()}</span><span className={cn('hidden w-fit rounded-md px-2 py-0.5 text-xs sm:block', r.paid ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive')}>{r.paid ? 'Paid' : 'Due'}</span><a href={r.href ?? '#'} aria-label={'Download ' + r.id} className="flex h-8 w-8 items-center justify-center justify-self-end rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground FOCUS"><IcDownload className="h-4 w-4" aria-hidden="true" /></a></li>)}</ul></section>
  )
}`),
  s('SettingsPaymentMethod', 'the card on file', 'The card used for billing, shown with only its last four digits, with a button to change it.', '<SettingsPaymentMethod brand="Visa" last4="4242" expires="08 / 28" />', String.raw`
export function SettingsPaymentMethod({ brand = 'Visa', last4 = '4242', expires = '08 / 28' }: { brand?: string; last4?: string; expires?: string }) {
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-5"><span className="flex h-11 w-16 items-center justify-center rounded-lg border border-border bg-muted text-xs font-medium text-foreground">{brand}</span><div className="min-w-0 flex-1"><p className="text-sm font-medium text-foreground">{brand} ending in {last4}</p><p className="text-sm text-muted-foreground">Expires {expires}. Only the last four digits are kept here.</p></div><a href="#update" className="${OUT}">Update card</a></section>
  )
}`, 4),
  s('SettingsTeamRoles', 'team members and their roles', 'Everyone on the team with a role they can be changed to, and a way to remove them.', '<SettingsTeamRoles roles={["Owner", "Admin", "Staff"]} people={[{ name: "Asha Rao", email: "Signed up 2022", role: "Owner" }, { name: "Dev Patel", email: "Signed up 2023", role: "Admin" }, { name: "Meera Iyer", email: "Signed up 2024", role: "Staff" }]} />', String.raw`
export function SettingsTeamRoles({ people = [], roles = [] }: { people?: { name: string; email?: string; role: string }[]; roles?: string[] }) {
  const [list, setList] = useState(people)
  return (
    <section className="rounded-2xl border border-border bg-card"><h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">Team</h3><ul className="divide-y divide-border">{list.map(p => <li key={p.name} className="flex flex-wrap items-center gap-3 px-5 py-3.5"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(p.name)}</span><span className="min-w-0 flex-1 text-sm"><span className="block text-foreground">{p.name}</span><span className="block text-muted-foreground">{p.email}</span></span><select aria-label={'Role for ' + p.name} value={p.role} disabled={p.role === 'Owner'} onChange={e => setList(l => l.map(x => x.name === p.name ? { ...x, role: e.target.value } : x))} className="h-9 rounded-lg border border-border bg-background px-2 text-sm text-foreground disabled:opacity-60 FOCUS">{roles.map(r => <option key={r}>{r}</option>)}</select><button type="button" aria-label={'Remove ' + p.name} disabled={p.role === 'Owner'} onClick={() => setList(l => l.filter(x => x.name !== p.name))} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-30 FOCUS"><IcTrash2 className="h-4 w-4" aria-hidden="true" /></button></li>)}</ul></section>
  )
}`, 6),
  s('SettingsApiKeys', 'keys that can be copied or revoked', 'Access keys shown hidden, with copy, revoke and a button to make a new one.', '<SettingsApiKeys keys={[{ name: "Website form", tail: "7f3a", made: "2 Jan 2026" }, { name: "Accounting sheet", tail: "b91c", made: "14 Feb 2026" }]} />', String.raw`
export function SettingsApiKeys({ keys = [] }: { keys?: { name: string; tail: string; made: string }[] }) {
  const [list, setList] = useState(keys)
  const [copied, setCopied] = useState('')
  return (
    <section className="rounded-2xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border px-5 py-4"><h3 className="text-sm font-medium text-foreground">Access keys</h3><button type="button" onClick={() => setList(l => [...l, { name: 'New key', tail: Math.random().toString(16).slice(2, 6), made: 'Today' }])} className="${OUT} h-9">Make a key</button></div><ul className="divide-y divide-border">{list.map(k => <li key={k.tail} className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm"><span className="min-w-0 flex-1"><span className="block text-foreground">{k.name}</span><span className="block font-mono text-xs text-muted-foreground">{'••••••••••' + k.tail} · made {k.made}</span></span><button type="button" onClick={() => { setCopied(k.tail); setTimeout(() => setCopied(''), 1500) }} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs text-foreground transition-colors hover:bg-muted FOCUS">{copied === k.tail ? <IcCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <IcCopy className="h-3.5 w-3.5" aria-hidden="true" />}{copied === k.tail ? 'Copied' : 'Copy'}</button><button type="button" onClick={() => setList(l => l.filter(x => x.tail !== k.tail))} className="h-8 rounded-md px-2.5 text-xs text-destructive transition-colors hover:bg-destructive/10 FOCUS">Revoke</button></li>)}</ul></section>
  )
}`, 6),
  s('SettingsProfileForm', 'name, email and a photo', 'A form for the account owner with a photo upload, fields and a Save that says when it is done.', '<SettingsProfileForm name="Asha Rao" />', String.raw`
export function SettingsProfileForm({ name = 'Asha Rao', email = '', onSave }: { name?: string; email?: string; onSave?: (v: { name: string; email: string }) => void }) {
  const [n, setN] = useState(name); const [e, setE] = useState(email); const [saved, setSaved] = useState(false)
  return (
    <form onSubmit={ev => { ev.preventDefault(); onSave?.({ name: n, email: e }); setSaved(true); setTimeout(() => setSaved(false), 2000) }} className="space-y-5 rounded-2xl border border-border bg-card p-6 text-sm text-foreground"><div className="flex items-center gap-4"><span className="flex h-16 w-16 items-center justify-center rounded-full bg-muted font-display text-xl">{moreInitials(n || 'A')}</span><label className="${OUT} cursor-pointer">Change photo<input type="file" accept="image/*" className="sr-only" /></label></div>
      <label className="block">Full name<input value={n} onChange={x => setN(x.target.value)} className="${FIELD} mt-1.5" /></label><label className="block">Email<input type="email" value={e} onChange={x => setE(x.target.value)} placeholder="you@yourbusiness.in" className="${FIELD} mt-1.5" /></label>
      <div className="flex items-center gap-3"><button type="submit" className="${BTN}">Save changes</button><span role="status" className="text-sm text-primary">{saved ? 'Saved' : ''}</span></div></form>
  )
}`, 5),
  s('SettingsNotifyGrid', 'which alerts go where', 'A grid of events down the side and channels across, each a switch, so people choose how to hear.', '<SettingsNotifyGrid channels={["Email", "SMS", "In the app"]} events={["New booking", "Payment received", "Customer message", "Weekly summary"]} />', String.raw`
export function SettingsNotifyGrid({ channels = [], events = [] }: { channels?: string[]; events?: string[] }) {
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(events.flatMap((e, i) => channels.map((c, j) => [e + '|' + c, (i + j) % 2 === 0]))))
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full text-sm"><thead><tr className="border-b border-border text-left"><th scope="col" className="px-5 py-3 font-medium text-muted-foreground">Tell me about</th>{channels.map(c => <th key={c} scope="col" className="px-3 py-3 text-center font-medium text-muted-foreground">{c}</th>)}</tr></thead><tbody>{events.map(e => <tr key={e} className="border-b border-border last:border-b-0"><th scope="row" className="px-5 py-3 text-left font-normal text-foreground">{e}</th>{channels.map(c => { const k = e + '|' + c; return <td key={c} className="px-3 py-3 text-center"><input type="checkbox" aria-label={e + ' by ' + c} checked={!!on[k]} onChange={() => setOn(s => ({ ...s, [k]: !s[k] }))} className="h-4 w-4 accent-primary" /></td> })}</tr>)}</tbody></table></div>
  )
}`, 6),
  s('SettingsDangerZone', 'delete with a typed word', 'A red-edged box for deleting the account that only works once the business name is typed.', '<SettingsDangerZone confirmWord="Spoke and Chain" />', String.raw`
export function SettingsDangerZone({ confirmWord = 'Spoke and Chain', onDelete }: { confirmWord?: string; onDelete?: () => void }) {
  const [t, setT] = useState('')
  const ok = t.trim() === confirmWord
  return (
    <section className="rounded-2xl border border-destructive/50 p-6"><h3 className="text-base font-medium text-destructive">Delete this business</h3><p className="mt-1 text-sm text-muted-foreground">This removes your bookings, customers and settings for good. Download a copy first if you want one.</p><label className="mt-4 block text-sm text-foreground">Type <strong className="font-medium">{confirmWord}</strong> to continue<input value={t} onChange={e => setT(e.target.value)} className="${FIELD} mt-1.5" /></label><button type="button" disabled={!ok} onClick={onDelete} className="mt-4 inline-flex h-10 items-center rounded-lg bg-destructive px-4 text-sm font-medium text-destructive-foreground transition-opacity disabled:opacity-40 FOCUS">Delete everything</button></section>
  )
}`, 5),
  s('SettingsSignedInDevices', 'where you are signed in', 'The phones and computers signed in, which one is this, and a button to sign the others out.', '<SettingsSignedInDevices devices={[{ name: "Chrome on Windows", place: "Pune", when: "Now", here: true }, { name: "Android phone", place: "Pune", when: "2 hours ago" }, { name: "Safari on iPad", place: "Mumbai", when: "6 days ago" }]} />', String.raw`
export function SettingsSignedInDevices({ devices = [] }: { devices?: { name: string; place?: string; when: string; here?: boolean }[] }) {
  const [list, setList] = useState(devices)
  return (
    <section className="rounded-2xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border px-5 py-4"><h3 className="text-sm font-medium text-foreground">Where you are signed in</h3><button type="button" onClick={() => setList(l => l.filter(d => d.here))} className="text-sm text-destructive underline-offset-4 hover:underline FOCUS">Sign out the others</button></div><ul className="divide-y divide-border">{list.map(d => <li key={d.name} className="flex items-center gap-4 px-5 py-3.5 text-sm"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground"><IcGlobe className="h-4 w-4" aria-hidden="true" /></span><span className="flex-1"><span className="block text-foreground">{d.name}{d.here && <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">This device</span>}</span><span className="block text-muted-foreground">{d.place} · {d.when}</span></span></li>)}</ul></section>
  )
}`, 5),
  s('SettingsOpeningHours', 'opening hours for each day', 'Each day with an open and close time and a switch for closed days, for businesses with set hours.', '<SettingsOpeningHours />', String.raw`
export function SettingsOpeningHours({ days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], onChange }: { days?: string[]; onChange?: (h: Record<string, { open: string; close: string; closed: boolean }>) => void }) {
  const [h, setH] = useState<Record<string, { open: string; close: string; closed: boolean }>>(() => Object.fromEntries(days.map(d => [d, { open: '09:00', close: '19:00', closed: d === 'Sunday' }])))
  const set = (d: string, k: 'open' | 'close' | 'closed', v: string | boolean) => { const n = { ...h, [d]: { ...h[d], [k]: v } }; setH(n); onChange?.(n) }
  return (
    <section className="rounded-2xl border border-border bg-card"><h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">Opening hours</h3><ul className="divide-y divide-border">{days.map(d => <li key={d} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-5 py-3 text-sm sm:grid-cols-[6.5rem_1fr_auto]"><span className="text-foreground">{d}</span>{h[d].closed ? <span className="col-span-2 row-start-2 text-muted-foreground sm:col-span-1 sm:row-start-auto">Closed</span> : <span className="col-span-2 row-start-2 flex items-center gap-2 sm:col-span-1 sm:row-start-auto"><input type="time" aria-label={d + ' opens'} value={h[d].open} onChange={e => set(d, 'open', e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-foreground FOCUS" /><span className="text-muted-foreground">to</span><input type="time" aria-label={d + ' closes'} value={h[d].close} onChange={e => set(d, 'close', e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-foreground FOCUS" /></span>}<label className="flex items-center gap-2 text-muted-foreground"><input type="checkbox" checked={h[d].closed} onChange={e => set(d, 'closed', e.target.checked)} className="h-4 w-4 accent-primary" />Closed</label></li>)}</ul></section>
  )
}`, 6),
]

const m = mk('Messaging and activity', 'Message')
export const MESSAGING: Piece[] = [
  m('MessageThreadList', 'conversations with the last line', 'A list of conversations, each with a picture, the last message, the time and an unread count.', '<MessageThreadList threads={[{ name: "Anita Deshmukh", last: "Can I move Saturday to Sunday?", time: "9:42", unread: 2 }, { name: "Gear House", last: "Your order has shipped.", time: "Yesterday" }, { name: "Rahul Mehta", last: "Thanks, runs perfectly now.", time: "Mon" }]} />', String.raw`
export function MessageThreadList({ threads = [], onPick }: { threads?: { name: string; last: string; time: string; unread?: number }[]; onPick?: (n: string) => void }) {
  const [on, setOn] = useState(threads[0]?.name ?? '')
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">{threads.map(t => <li key={t.name}><button type="button" aria-current={on === t.name} onClick={() => { setOn(t.name); onPick?.(t.name) }} className={cn('flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors FOCUS', on === t.name ? 'bg-muted' : 'hover:bg-muted/50')}><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">{moreInitials(t.name)}</span><span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-2"><span className={cn('truncate text-sm', t.unread ? 'font-medium text-foreground' : 'text-foreground')}>{t.name}</span><span className="shrink-0 text-xs text-muted-foreground">{t.time}</span></span><span className="mt-0.5 flex items-center justify-between gap-2"><span className="truncate text-sm text-muted-foreground">{t.last}</span>{t.unread ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">{t.unread}</span> : null}</span></span></button></li>)}</ul>
  )
}`, 6),
  m('MessageChatWindow', 'a chat you can type into', 'Messages in bubbles with a box at the bottom; sending adds your message and scrolls to it.', '<MessageChatWindow with="Anita Deshmukh" messages={[{ from: "them", text: "Hello! Is the bike ready?" }, { from: "me", text: "Yes, you can collect it after 4." }, { from: "them", text: "Great, thank you." }]} />', String.raw`
export function MessageChatWindow({ with: who = 'Anita Deshmukh', messages = [], onSend }: { with?: string; messages?: { from: 'me' | 'them'; text: string }[]; onSend?: (t: string) => void }) {
  const [list, setList] = useState(messages)
  const [t, setT] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [list.length])
  const send = () => { const v = t.trim(); if (!v) return; setList(l => [...l, { from: 'me', text: v }]); onSend?.(v); setT('') }
  return (
    <section className="flex h-96 flex-col overflow-hidden rounded-2xl border border-border bg-card"><header className="flex items-center gap-3 border-b border-border px-4 py-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(who)}</span><span className="text-sm font-medium text-foreground">{who}</span></header>
      <div className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">{list.map((m, i) => <div key={i} className={cn('flex', m.from === 'me' ? 'justify-end' : 'justify-start')}><p className={cn('max-w-[80%] rounded-2xl px-3.5 py-2 text-sm', m.from === 'me' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted text-foreground')}>{m.text}</p></div>)}<div ref={end} /></div>
      <form onSubmit={e => { e.preventDefault(); send() }} className="flex gap-2 border-t border-border p-3"><input value={t} onChange={e => setT(e.target.value)} placeholder="Type a message" aria-label="Message" className="h-10 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" /><button type="submit" aria-label="Send" className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 FOCUS"><IcSend className="h-4 w-4" aria-hidden="true" /></button></form></section>
  )
}`, 8),
  m('MessageCommentThread', 'comments with replies and likes', 'Comments with a reply box that opens under each one, and a like that counts.', '<MessageCommentThread comments={[{ name: "Meera Iyer", text: "The new price list is much clearer.", when: "1 hour ago", likes: 3, replies: [{ name: "Asha Rao", text: "Thank you, Meera!", when: "40 min ago" }] }, { name: "Kabir Shah", text: "Can you add the weekend rates too?", when: "3 hours ago", likes: 1 }]} />', String.raw`
type McC = { name: string; text: string; when: string; likes?: number; replies?: McC[] }
function McItem({ c, depth = 0 }: { c: McC; depth?: number }) {
  const [likes, setLikes] = useState(c.likes ?? 0); const [liked, setLiked] = useState(false); const [reply, setReply] = useState(false); const [sent, setSent] = useState<McC[]>([])
  const [t, setT] = useState('')
  return (
    <li className={cn(depth > 0 && 'ml-10 mt-4')}><div className="flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(c.name)}</span><div className="min-w-0 flex-1"><p className="text-sm"><span className="font-medium text-foreground">{c.name}</span> <span className="text-muted-foreground">{c.when}</span></p><p className="mt-0.5 text-sm text-foreground">{c.text}</p><p className="mt-1.5 flex gap-4 text-xs text-muted-foreground"><button type="button" aria-pressed={liked} onClick={() => { setLiked(!liked); setLikes(likes + (liked ? -1 : 1)) }} className={cn('inline-flex items-center gap-1 transition-colors hover:text-foreground FOCUS', liked && 'text-primary')}><IcThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />{likes}</button><button type="button" onClick={() => setReply(!reply)} className="transition-colors hover:text-foreground FOCUS">Reply</button></p>
      {reply && <form onSubmit={e => { e.preventDefault(); if (t.trim()) { setSent(s => [...s, { name: 'You', text: t.trim(), when: 'now' }]); setT(''); setReply(false) } }} className="mt-2 flex gap-2"><input value={t} onChange={e => setT(e.target.value)} aria-label={'Reply to ' + c.name} autoFocus placeholder="Write a reply" className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground FOCUS" /><button type="submit" className="h-9 rounded-lg bg-primary px-3 text-sm text-primary-foreground FOCUS">Post</button></form>}</div></div>
      {[...(c.replies ?? []), ...sent].length > 0 && <ul>{[...(c.replies ?? []), ...sent].map((r, i) => <McItem key={i} c={r} depth={depth + 1} />)}</ul>}</li>
  )
}
export function MessageCommentThread({ comments = [] }: { comments?: McC[] }) {
  return <ul className="space-y-5">{comments.map((c, i) => <McItem key={i} c={c} />)}</ul>
}`, 8),
  m('MessagePinnedPost', 'a pinned announcement', 'A post from the owner that stays at the top, with who wrote it, when, and a button to read more.', '<MessagePinnedPost title="Closed on Diwali" text="We will be closed from 1 to 3 November. Orders placed before 30 October will still be ready in time." by="Asha Rao" when="2 days ago" />', String.raw`
export function MessagePinnedPost({ title = 'Closed on Diwali', text, by = 'Asha Rao', when = '2 days ago' }: { title?: string; text?: string; by?: string; when?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="rounded-2xl border border-foreground/30 bg-card p-6"><p className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground"><IcBookmark className="h-3.5 w-3.5" aria-hidden="true" />Pinned</p><h3 className="font-display text-2xl text-foreground">{title}</h3><p className={cn('mt-2 text-sm leading-relaxed text-muted-foreground', !open && 'line-clamp-2')}>{text}</p><div className="mt-4 flex items-center justify-between text-xs text-muted-foreground"><span>{by} · {when}</span><button type="button" onClick={() => setOpen(!open)} className="text-foreground underline underline-offset-4 FOCUS">{open ? 'Show less' : 'Read more'}</button></div></article>
  )
}`, 5),
  m('MessageReadTicks', 'sent, delivered and read', 'Messages that show one tick when sent, two when delivered and filled when read.', '<MessageReadTicks items={[{ text: "Your bike is ready", state: "read", time: "10:02" }, { text: "Collect it after 4 pm", state: "delivered", time: "10:03" }, { text: "Bring the receipt", state: "sent", time: "10:04" }]} />', String.raw`
export function MessageReadTicks({ items = [] }: { items?: { text: string; state: 'sent' | 'delivered' | 'read'; time: string }[] }) {
  return (
    <div className="max-w-sm space-y-2">{items.map((m, i) => <div key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground"><p>{m.text}</p><p className="mt-1 flex items-center justify-end gap-1 text-xs text-primary-foreground/80">{m.time}<span aria-label={m.state} className="inline-flex"><IcCheck className="h-3 w-3" aria-hidden="true" />{m.state !== 'sent' && <IcCheck className={cn('-ml-1.5 h-3 w-3', m.state === 'read' ? 'text-primary-foreground' : 'opacity-60')} aria-hidden="true" />}</span></p></div>)}</div>
  )
}`, 4),
  m('MessageQuickReplies', 'canned replies as chips', 'Chips with ready answers; pressing one puts it in the message box to send or edit.', '<MessageQuickReplies replies={["Yes, that works", "Can we do 5 pm instead?", "Thank you!", "Please send the invoice"]} />', String.raw`
export function MessageQuickReplies({ replies = [], onSend }: { replies?: string[]; onSend?: (t: string) => void }) {
  const [t, setT] = useState('')
  return (
    <div className="space-y-3"><div className="flex flex-wrap gap-2">{replies.map(r => <button key={r} type="button" onClick={() => setT(r)} className="rounded-full border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{r}</button>)}</div><form onSubmit={e => { e.preventDefault(); if (t.trim()) { onSend?.(t.trim()); setT('') } }} className="flex gap-2"><input value={t} onChange={e => setT(e.target.value)} aria-label="Message" placeholder="Pick a reply or type" className="h-10 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" /><button type="submit" className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground FOCUS">Send</button></form></div>
  )
}`, 5),
  m('MessageAuditLog', 'who changed what, and when', 'A record of changes with the person, what they did to what, and the time, newest first.', '<MessageAuditLog rows={[{ who: "Asha Rao", did: "changed the price of", what: "Full service", when: "Today, 4:10 pm" }, { who: "Dev Patel", did: "deleted", what: "Booking 1038", when: "Today, 1:25 pm" }, { who: "Meera Iyer", did: "added", what: "Customer Kabir Shah", when: "Yesterday, 6:02 pm" }]} />', String.raw`
export function MessageAuditLog({ title = 'Activity log', rows = [] }: { title?: string; rows?: { who: string; did: string; what: string; when: string }[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card"><h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">{title}</h3><ol className="divide-y divide-border">{rows.map((r, i) => <li key={i} className="flex items-start gap-3 px-5 py-3.5 text-sm"><span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(r.who)}</span><p className="flex-1 text-foreground"><span className="font-medium">{r.who}</span> <span className="text-muted-foreground">{r.did}</span> <span className="font-medium">{r.what}</span></p><time className="shrink-0 text-xs text-muted-foreground">{r.when}</time></li>)}</ol></section>
  )
}`, 5),
  m('MessageNotificationGroups', 'notifications by day, mark all read', 'Notifications grouped under Today and Earlier, each with a dot until read, and a Mark all read.', '<MessageNotificationGroups groups={[{ day: "Today", items: [{ text: "New booking from Anita", time: "9:42" }, { text: "Payment of Rs 1,850 received", time: "8:10" }] }, { day: "Earlier", items: [{ text: "Your weekly summary is ready", time: "Mon" }] }]} />', String.raw`
export function MessageNotificationGroups({ groups = [] }: { groups?: { day: string; items: { text: string; time: string }[] }[] }) {
  const all = groups.flatMap(g => g.items.map(i => g.day + i.text))
  const [read, setRead] = useState<string[]>([])
  const unread = all.filter(k => !read.includes(k)).length
  return (
    <section className="rounded-2xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border px-5 py-4"><h3 className="text-sm font-medium text-foreground">Notifications <span className="ml-1 text-muted-foreground">({unread} new)</span></h3><button type="button" disabled={!unread} onClick={() => setRead(all)} className="text-sm text-foreground underline underline-offset-4 disabled:opacity-40 FOCUS">Mark all read</button></div>{groups.map(g => <div key={g.day}><p className="bg-muted/60 px-5 py-1.5 text-xs text-muted-foreground">{g.day}</p><ul className="divide-y divide-border">{g.items.map(i => { const k = g.day + i.text; const isNew = !read.includes(k); return <li key={k}><button type="button" onClick={() => setRead(r => r.includes(k) ? r : [...r, k])} className="flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm transition-colors hover:bg-muted/50 FOCUS"><span aria-label={isNew ? 'Unread' : undefined} className={cn('h-2 w-2 shrink-0 rounded-full', isNew ? 'bg-primary' : 'bg-transparent')} /><span className={cn('flex-1', isNew ? 'font-medium text-foreground' : 'text-muted-foreground')}>{i.text}</span><span className="text-xs text-muted-foreground">{i.time}</span></button></li> })}</ul></div>)}</section>
  )
}`, 6),
  m('MessageMentionBox', 'type @ to pick a person', 'A message box that shows a short list of people when you type @ and puts their name in.', '<MessageMentionBox people={["Asha Rao", "Dev Patel", "Meera Iyer", "Kabir Shah"]} />', String.raw`
export function MessageMentionBox({ people = [], onSend }: { people?: string[]; onSend?: (t: string) => void }) {
  const [t, setT] = useState('')
  const m = /@(\w*)$/.exec(t)
  const list = m ? people.filter(p => p.toLowerCase().startsWith(m[1].toLowerCase()) || p.toLowerCase().split(' ').some(w => w.startsWith(m[1].toLowerCase()))) : []
  return (
    <div className="relative"><textarea value={t} onChange={e => setT(e.target.value)} rows={3} aria-label="Message" placeholder="Write a note. Type @ to mention someone." className="w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" />
      {m && list.length > 0 && <ul role="listbox" className="absolute bottom-full z-10 mb-1 w-56 overflow-hidden rounded-lg border border-border bg-popover shadow-md">{list.map(p => <li key={p} role="option" aria-selected={false}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setT(t.replace(/@\w*$/, '@' + p.split(' ')[0] + ' '))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted FOCUS"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs">{moreInitials(p)}</span>{p}</button></li>)}</ul>}
      <div className="mt-2 flex justify-end"><button type="button" disabled={!t.trim()} onClick={() => { onSend?.(t); setT('') }} className="${BTN} disabled:opacity-50">Post</button></div></div>
  )
}`, 6),
  m('MessageComposerTools', 'a box with attach, emoji and send', 'A message box with buttons underneath to attach a file, add a face and send.', '<MessageComposerTools />', String.raw`
export function MessageComposerTools({ onSend }: { onSend?: (t: string, files: string[]) => void }) {
  const [t, setT] = useState(''); const [files, setFiles] = useState<string[]>([])
  const faces = ['🙂', '👍', '🙏', '🎉']
  return (
    <form onSubmit={e => { e.preventDefault(); if (t.trim() || files.length) { onSend?.(t, files); setT(''); setFiles([]) } }} className="rounded-2xl border border-border bg-card p-3 focus-within:border-foreground"><textarea value={t} onChange={e => setT(e.target.value)} rows={2} aria-label="Message" placeholder="Write a message" className="w-full resize-none bg-transparent px-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none" />{files.length > 0 && <ul className="mb-2 flex flex-wrap gap-2">{files.map(f => <li key={f} className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs text-foreground"><IcPaperclip className="h-3 w-3" aria-hidden="true" />{f}</li>)}</ul>}
      <div className="flex items-center gap-1"><label className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><IcPaperclip className="h-4 w-4" aria-hidden="true" /><span className="sr-only">Attach a file</span><input type="file" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) setFiles(x => [...x, f.name]) }} /></label>{faces.map(f => <button key={f} type="button" aria-label={'Add ' + f} onClick={() => setT(x => x + f)} className="flex h-9 w-9 items-center justify-center rounded-lg text-lg transition-colors hover:bg-muted FOCUS">{f}</button>)}<button type="submit" className="${BTN} ml-auto h-9">Send</button></div></form>
  )
}`, 6),
]
