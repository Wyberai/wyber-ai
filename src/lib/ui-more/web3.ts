import { piece, MARKETING, type Piece, type PieceCategory, type WebKind } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 8, kinds: WebKind[] = MARKETING): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds, credits, blurb, usage }, source.split('FOCUS').join(FOCUS))
const BTN = 'inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS'
const FIELD = 'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS'
const LINKS = `[{ label: 'Services', href: '#services' }, { label: 'Work', href: '#work' }, { label: 'About', href: '#about' }, { label: 'Contact', href: '#contact' }]`
const NTYPE = String.raw`type SnLink = { label: string; href: string }`

const nv = mk('Navigation', 'Menu')
export const WEB_NAV: Piece[] = [
  nv('MenuFloatingPill', 'a floating pill', 'A rounded bar that floats a little below the top, with the name, links and one button.', `<div className="relative h-24"><MenuFloatingPill brand="Spoke and Chain" links={${LINKS}} cta="Book" /></div>`, NTYPE + String.raw`
export function MenuFloatingPill({ brand = 'Spoke and Chain', links = [], cta = 'Book', href = '#book' }: { brand?: string; links?: SnLink[]; cta?: string; href?: string }) {
  return (
    <nav aria-label="Main" className="absolute inset-x-0 top-4 z-30 mx-auto flex w-[min(92%,52rem)] items-center gap-4 rounded-full border border-border bg-background/95 py-2 pl-6 pr-2 shadow-md"><a href="#main" className="font-display text-lg text-foreground FOCUS">{brand}</a><ul className="ml-auto hidden items-center gap-1 md:flex">{links.map(l => <li key={l.href}><a href={l.href} className="rounded-full px-3.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground FOCUS">{l.label}</a></li>)}</ul><a href={href} className="ml-auto inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 md:ml-0 FOCUS">{cta}</a></nav>
  )
}`, 7),
  nv('MenuDotActive', 'a small dot under the current link', 'Plain links with a small dot under the page you are on, and nothing else.', `<MenuDotActive brand="Spoke and Chain" links={${LINKS}} />`, String.raw`
export function MenuDotActive({ brand = 'Spoke and Chain', links = [] }: { brand?: string; links?: SnLink[] }) {
  const [on, setOn] = useState(links[0]?.href ?? '')
  return (
    <header className="border-b border-border"><nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a><ul className="flex gap-7">{links.map(l => <li key={l.href}><a href={l.href} aria-current={on === l.href ? 'page' : undefined} onClick={() => setOn(l.href)} className={cn('relative flex flex-col items-center py-2 text-sm transition-colors FOCUS', on === l.href ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>{l.label}<span aria-hidden="true" className={cn('absolute -bottom-0.5 h-1 w-1 rounded-full bg-primary transition-opacity', on === l.href ? 'opacity-100' : 'opacity-0')} /></a></li>)}</ul></nav></header>
  )
}`, 5),
  nv('MenuLanguageSwitch', 'with a language switch', 'Links with a small switch for the language, so the same page can be read in English, Hindi or Marathi.', `<MenuLanguageSwitch brand="Spoke and Chain" links={${LINKS}} langs={['EN', 'हिं', 'मरा']} />`, String.raw`
export function MenuLanguageSwitch({ brand = 'Spoke and Chain', links = [], langs = ['EN', 'हिं', 'मरा'], onLang }: { brand?: string; links?: SnLink[]; langs?: string[]; onLang?: (l: string) => void }) {
  const [on, setOn] = useState(langs[0])
  return (
    <header className="border-b border-border"><nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a><ul className="ml-6 hidden gap-6 md:flex">{links.map(l => <li key={l.href}><a href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground FOCUS">{l.label}</a></li>)}</ul><div role="group" aria-label="Language" className="ml-auto inline-flex rounded-full border border-border p-0.5">{langs.map(l => <button key={l} type="button" aria-pressed={on === l} onClick={() => { setOn(l); onLang?.(l) }} className={cn('h-8 min-w-9 rounded-full px-2.5 text-sm transition-colors FOCUS', on === l ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>{l}</button>)}</div></nav></header>
  )
}`, 6),
  nv('MenuCallNumber', 'the phone number up front', 'A header that puts the phone number big on the right with a call button, for businesses people ring.', `<MenuCallNumber brand="Sharma Electricals" links={${LINKS}} phone="+91 98765 43210" hours="Open until 8 pm" />`, String.raw`
export function MenuCallNumber({ brand = 'Sharma Electricals', links = [], phone = '+91 98765 43210', hours = 'Open until 8 pm' }: { brand?: string; links?: SnLink[]; phone?: string; hours?: string }) {
  return (
    <header className="border-b border-border"><nav aria-label="Main" className="mx-auto flex h-[4.5rem] max-w-[1200px] items-center gap-6 px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a><ul className="ml-6 hidden gap-6 lg:flex">{links.map(l => <li key={l.href}><a href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground FOCUS">{l.label}</a></li>)}</ul><a href={'tel:' + phone.replace(/\s/g, '')} className="ml-auto flex items-center gap-3 rounded-xl border border-border px-4 py-2 transition-colors hover:bg-muted FOCUS"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground"><IcPhone className="h-4 w-4" aria-hidden="true" /></span><span className="text-left"><span className="block text-sm font-medium tabular-nums text-foreground">{phone}</span><span className="block text-xs text-muted-foreground">{hours}</span></span></a></nav></header>
  )
}`, 7),
  nv('MenuSideDrawer', 'a button that opens a side drawer', 'A hamburger that slides a panel in from the right with the links, the phone number and a close button.', `<MenuSideDrawer brand="Spoke and Chain" links={${LINKS}} phone="+91 98765 43210" />`, String.raw`
export function MenuSideDrawer({ brand = 'Spoke and Chain', links = [], phone }: { brand?: string; links?: SnLink[]; phone?: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [open])
  return (
    <header className="border-b border-border"><div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a><button type="button" aria-expanded={open} aria-label="Open menu" onClick={() => setOpen(true)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-foreground FOCUS"><IcMenu className="h-5 w-5" aria-hidden="true" /></button></div>
      <AnimatePresence>{open && <><motion.div key="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-foreground/50" /><motion.aside key="panel" role="dialog" aria-label="Menu" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.25 }} className="fixed inset-y-0 right-0 z-50 flex w-[min(88%,22rem)] flex-col bg-background p-6 shadow-xl"><button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="ml-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border text-foreground FOCUS"><IcX className="h-5 w-5" aria-hidden="true" /></button><ul className="mt-8 space-y-1">{links.map(l => <li key={l.href}><a href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-3 font-display text-2xl text-foreground transition-colors hover:bg-muted FOCUS">{l.label}</a></li>)}</ul>{phone && <a href={'tel:' + phone.replace(/\s/g, '')} className="${BTN} mt-auto">{phone}</a>}</motion.aside></>}</AnimatePresence></header>
  )
}`, 8),
  nv('MenuSectionAnchors', 'a bar of anchors that follows your place', 'A slim bar under the header listing the sections of a long page and lighting the one in view.', `<MenuSectionAnchors items={[{ id: 'menu', label: 'Menu' }, { id: 'about', label: 'About' }, { id: 'reviews', label: 'Reviews' }, { id: 'visit', label: 'Visit' }]} />`, String.raw`
export function MenuSectionAnchors({ items = [] }: { items?: { id: string; label: string }[] }) {
  const [on, setOn] = useState(items[0]?.id ?? '')
  useEffect(() => {
    const els = items.map(i => document.getElementById(i.id)).filter(Boolean) as HTMLElement[]
    if (!els.length || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => { const v = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setOn(v.target.id) }, { rootMargin: '-30% 0px -60% 0px' })
    els.forEach(e => io.observe(e)); return () => io.disconnect()
  }, [items])
  return (
    <nav aria-label="On this page" className="sticky top-0 z-20 overflow-x-auto border-b border-border bg-background/95"><ul className="mx-auto flex max-w-[1200px] gap-1 px-5 sm:px-8">{items.map(i => <li key={i.id}><a href={'#' + i.id} onClick={() => setOn(i.id)} aria-current={on === i.id ? 'true' : undefined} className={cn('block border-b-2 px-4 py-3.5 text-sm transition-colors FOCUS', on === i.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>{i.label}</a></li>)}</ul></nav>
  )
}`, 6),
  nv('MenuFullScreen', 'a menu that fills the screen', 'A button that opens a full-screen menu with very large numbered links and the contact line at the foot.', `<MenuFullScreen brand="Spoke and Chain" links={${LINKS}} contact="hello at spokeandchain" />`, String.raw`
export function MenuFullScreen({ brand = 'Spoke and Chain', links = [], contact }: { brand?: string; links?: SnLink[]; contact?: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [open])
  return (
    <header><div className="flex h-16 items-center justify-between px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a><button type="button" aria-expanded={open} onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm text-foreground FOCUS">Menu<IcMenu className="h-4 w-4" aria-hidden="true" /></button></div>
      <AnimatePresence>{open && <motion.div role="dialog" aria-modal="true" aria-label="Menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex flex-col bg-foreground text-background"><div className="flex h-16 items-center justify-between px-5 sm:px-8"><span className="font-display text-xl">{brand}</span><button type="button" onClick={() => setOpen(false)} className="inline-flex h-10 items-center gap-2 rounded-full border border-background/40 px-4 text-sm FOCUS">Close<IcX className="h-4 w-4" aria-hidden="true" /></button></div><ul className="flex flex-1 flex-col justify-center gap-2 px-5 sm:px-8">{links.map((l, i) => <li key={l.href}><a href={l.href} onClick={() => setOpen(false)} className="group flex items-baseline gap-4 py-1 FOCUS"><span className="font-mono text-xs opacity-60">{String(i + 1).padStart(2, '0')}</span><span className="font-display text-[clamp(2.5rem,9vw,6rem)] leading-none transition-transform group-hover:translate-x-3">{l.label}</span></a></li>)}</ul>{contact && <p className="px-5 pb-8 text-sm opacity-70 sm:px-8">{contact}</p>}</motion.div>}</AnimatePresence></header>
  )
}`, 9),
  nv('MenuSearchOpen', 'a search that opens in the bar', 'A search icon that opens a box right in the header and shows matching pages as you type.', `<MenuSearchOpen brand="Spoke and Chain" pages={[{ label: 'Full service', href: '#service' }, { label: 'Puncture repair', href: '#puncture' }, { label: 'Opening hours', href: '#hours' }, { label: 'Book a visit', href: '#book' }]} />`, String.raw`
export function MenuSearchOpen({ brand = 'Spoke and Chain', pages = [] }: { brand?: string; pages?: SnLink[] }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState('')
  const found = q.trim() ? pages.filter(p => p.label.toLowerCase().includes(q.trim().toLowerCase())) : []
  return (
    <header className="relative border-b border-border"><div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a>{open ? <div className="relative ml-auto flex-1 sm:max-w-sm"><IcSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); setQ('') } }} aria-label="Search the site" placeholder="Search the site" className="h-10 w-full rounded-full border border-border bg-background pl-9 pr-10 text-sm text-foreground FOCUS" /><button type="button" aria-label="Close search" onClick={() => { setOpen(false); setQ('') }} className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted FOCUS"><IcX className="h-4 w-4" aria-hidden="true" /></button></div> : <button type="button" aria-label="Search" onClick={() => setOpen(true)} className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground FOCUS"><IcSearch className="h-4 w-4" aria-hidden="true" /></button>}</div>
      {open && q.trim() && <ul className="absolute right-5 top-16 z-20 w-72 overflow-hidden rounded-xl border border-border bg-popover shadow-md sm:right-8">{found.length ? found.map(f => <li key={f.href}><a href={f.href} className="block px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{f.label}</a></li>) : <li className="px-4 py-3 text-sm text-muted-foreground">Nothing found</li>}</ul>}</header>
  )
}`, 8),
  nv('MenuServicesDropdown', 'one dropdown with descriptions', 'A header where one item opens a short panel listing services, each with a line of what it is.', `<MenuServicesDropdown brand="Spoke and Chain" links={[{ label: 'About', href: '#about' }, { label: 'Contact', href: '#contact' }]} services={[{ label: 'Full service', text: 'Brakes, gears and chain, written up', href: '#service' }, { label: 'Puncture repair', text: 'Ready while you wait', href: '#puncture' }, { label: 'Custom builds', text: 'Pick the parts, we build it', href: '#build' }]} />`, String.raw`
export function MenuServicesDropdown({ brand = 'Spoke and Chain', links = [], services = [], label = 'Services' }: { brand?: string; links?: SnLink[]; services?: { label: string; text: string; href: string }[]; label?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => { const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }; const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; document.addEventListener('mousedown', out); document.addEventListener('keydown', esc); return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) } }, [])
  return (
    <header className="border-b border-border"><nav aria-label="Main" className="mx-auto flex h-16 max-w-[1200px] items-center gap-8 px-5 sm:px-8"><a href="#main" className="font-display text-xl text-foreground FOCUS">{brand}</a><ul className="ml-auto flex items-center gap-6"><li ref={ref} className="relative"><button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-sm text-foreground FOCUS">{label}<IcChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" /></button>{open && <ul className="absolute right-0 top-full z-20 mt-3 w-80 overflow-hidden rounded-xl border border-border bg-popover p-2 shadow-md">{services.map(s => <li key={s.href}><a href={s.href} className="block rounded-lg px-3 py-2.5 transition-colors hover:bg-muted FOCUS"><span className="block text-sm font-medium text-foreground">{s.label}</span><span className="block text-sm text-muted-foreground">{s.text}</span></a></li>)}</ul>}</li>{links.map(l => <li key={l.href}><a href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground FOCUS">{l.label}</a></li>)}</ul></nav></header>
  )
}`, 8),
  nv('MenuPageTabs', 'tabs that switch the page content', 'Tabs under the header that switch which part of a one-page site is shown: Menu, About or Reviews.', `<MenuPageTabs tabs={[{ label: 'Menu', content: 'Our menu changes with the season. Today: butter chicken, dal makhani and fresh naan.' }, { label: 'About', content: 'A family kitchen in Pune since 1998.' }, { label: 'Reviews', content: 'Rated 4.8 by 1,200 diners.' }]} />`, String.raw`
export function MenuPageTabs({ tabs = [] }: { tabs?: { label: string; content: React.ReactNode }[] }) {
  const [on, setOn] = useState(0)
  return (
    <div><div role="tablist" className="flex justify-center gap-8 border-b border-border">{tabs.map((t, i) => <button key={t.label} type="button" role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={cn('-mb-px border-b-2 px-1 py-4 font-display text-xl transition-colors FOCUS', i === on ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>{t.label}</button>)}</div><div role="tabpanel" className="mx-auto max-w-2xl px-5 py-12 text-center text-lg leading-relaxed text-foreground">{tabs[on]?.content}</div></div>
  )
}`, 6),
  nv('MenuTwoRowsCentered', 'name on top, links underneath', 'The name centred on a first row, then a thin rule and the links centred on a second row.', `<MenuTwoRowsCentered brand="Spoke and Chain" tagline="Bicycle repairs, Pune" links={${LINKS}} />`, String.raw`
export function MenuTwoRowsCentered({ brand = 'Spoke and Chain', tagline, links = [] }: { brand?: string; tagline?: string; links?: SnLink[] }) {
  return (
    <header className="text-center"><div className="py-6"><a href="#main" className="font-display text-4xl text-foreground FOCUS md:text-5xl">{brand}</a>{tagline && <p className="mt-1 text-sm text-muted-foreground">{tagline}</p>}</div><nav aria-label="Main" className="border-y border-border"><ul className="mx-auto flex max-w-[1200px] flex-wrap justify-center gap-x-8 gap-y-1 px-5 py-3">{links.map(l => <li key={l.href}><a href={l.href} className="text-sm text-foreground transition-colors hover:text-primary FOCUS">{l.label}</a></li>)}</ul></nav></header>
  )
}`, 5),
  nv('MenuPhoneActionBar', 'four big actions at the bottom of a phone', 'A bar fixed to the bottom of a phone screen with Call, WhatsApp, Directions and Book as large icons.', `<div className="relative h-24 overflow-hidden rounded-2xl border border-border"><MenuPhoneActionBar phone="+91 98765 43210" /></div>`, String.raw`
export function MenuPhoneActionBar({ phone = '+91 98765 43210', whatsapp = '#whatsapp', directions = '#visit', book = '#book' }: { phone?: string; whatsapp?: string; directions?: string; book?: string }) {
  const items = [{ label: 'Call', href: 'tel:' + phone.replace(/\s/g, ''), I: IcPhone }, { label: 'WhatsApp', href: whatsapp, I: IcMessageSquare }, { label: 'Directions', href: directions, I: IcMapPin }, { label: 'Book', href: book, I: IcCalendar }]
  return (
    <nav aria-label="Quick actions" className="absolute inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-background md:hidden">{items.map(i => <a key={i.label} href={i.href} className="flex flex-col items-center gap-1 py-3 text-xs text-foreground transition-colors hover:bg-muted FOCUS"><i.I className="h-5 w-5" aria-hidden="true" />{i.label}</a>)}</nav>
  )
}`, 6),
]

const cp = mk('Comparison', 'Compare')
export const COMPARE: Piece[] = [
  cp('CompareUsThem', 'us against the others, line by line', 'A table with a column for you and one for the others, each line ticked or crossed.', `<CompareUsThem title="Why customers switch" us="Spoke and Chain" them="The usual shop" rows={[{ label: 'Price agreed before work starts', us: true, them: false }, { label: 'A written note of every repair', us: true, them: false }, { label: 'Free pickup and drop', us: true, them: false }, { label: 'Open on Sundays', us: true, them: true }]} />`, String.raw`
export function CompareUsThem({ title = 'Why customers switch', us = 'Us', them = 'The usual', rows = [] }: { title?: string; us?: string; them?: string; rows?: { label: string; us: boolean; them: boolean }[] }) {
  const mark = (v: boolean, strong?: boolean) => v ? <IcCheckCircle2 className={cn('mx-auto h-6 w-6', strong ? 'text-primary' : 'text-muted-foreground')} aria-label="Yes" /> : <IcXCircle className="mx-auto h-6 w-6 text-muted-foreground/50" aria-label="No" />
  return (
    <MoreWrap><MoreHead title={title} center /><div className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-2xl border border-border"><div className="grid grid-cols-[1fr_7rem_7rem] items-center bg-muted/60 px-6 py-4 text-sm md:grid-cols-[1fr_9rem_9rem]"><span /><span className="text-center font-medium text-foreground">{us}</span><span className="text-center text-muted-foreground">{them}</span></div>{rows.map(r => <div key={r.label} className="grid grid-cols-[1fr_7rem_7rem] items-center border-t border-border px-6 py-4 md:grid-cols-[1fr_9rem_9rem]"><span className="text-sm text-foreground">{r.label}</span>{mark(r.us, true)}{mark(r.them)}</div>)}</div></MoreWrap>
  )
}`),
  cp('CompareWithWithout', 'with us, without us', 'Two panels side by side, one for how it is without you and one for how it is with you.', `<CompareWithWithout title="The difference" without={['Phone calls to book', 'Paper notebook for bills', 'Chasing payments by hand']} withUs={['Customers book online', 'Bills made for you each month', 'Reminders sent on their own']} />`, String.raw`
export function CompareWithWithout({ title = 'The difference', without = [], withUs = [] }: { title?: string; without?: string[]; withUs?: string[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><div className="mt-12 grid gap-5 md:grid-cols-2"><section className="rounded-2xl border border-border bg-muted/40 p-8"><h3 className="font-display text-2xl text-muted-foreground">Without</h3><ul className="mt-5 space-y-3">{without.map(x => <li key={x} className="flex gap-3 text-base text-muted-foreground"><IcX className="mt-1 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />{x}</li>)}</ul></section><section className="rounded-2xl border-2 border-foreground bg-card p-8"><h3 className="font-display text-2xl text-foreground">With us</h3><ul className="mt-5 space-y-3">{withUs.map(x => <li key={x} className="flex gap-3 text-base text-foreground"><IcCheck className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{x}</li>)}</ul></section></div></MoreWrap>
  )
}`),
  cp('CompareSpecsTwo', 'two products, spec by spec', 'Two products side by side with every specification on a row, the better one marked.', `<CompareSpecsTwo a={{ name: 'City 7', price: '14,500' }} b={{ name: 'Trail 21', price: '24,900' }} rows={[{ label: 'Gears', a: '7', b: '21', better: 'b' }, { label: 'Weight', a: '13.5 kg', b: '12.1 kg', better: 'b' }, { label: 'Frame', a: 'Steel', b: 'Aluminium', better: 'b' }, { label: 'Price', a: 'Rs 14,500', b: 'Rs 24,900', better: 'a' }]} />`, String.raw`
export function CompareSpecsTwo({ title = 'Which one?', a, b, rows = [] }: { title?: string; a: { name: string; price?: string }; b: { name: string; price?: string }; rows?: { label: string; a: string; b: string; better?: 'a' | 'b' }[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><div className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-2xl border border-border"><div className="grid grid-cols-[6rem_1fr_1fr] bg-muted/60 px-5 py-5 text-center md:grid-cols-[9rem_1fr_1fr]"><span /><span className="font-display text-xl text-foreground">{a.name}</span><span className="font-display text-xl text-foreground">{b.name}</span></div>{rows.map(r => <div key={r.label} className="grid grid-cols-[6rem_1fr_1fr] items-center border-t border-border px-5 py-3.5 text-center text-sm md:grid-cols-[9rem_1fr_1fr]"><span className="text-left text-muted-foreground">{r.label}</span><span className={cn('rounded-md py-1', r.better === 'a' ? 'bg-primary/10 font-medium text-primary' : 'text-foreground')}>{r.a}</span><span className={cn('rounded-md py-1', r.better === 'b' ? 'bg-primary/10 font-medium text-primary' : 'text-foreground')}>{r.b}</span></div>)}</div></MoreWrap>
  )
}`, 8),
  cp('CompareThreeWays', 'three ways to do it, good and bad', 'Three options in columns, each with what is good and what is not, and the one you suggest marked.', `<CompareThreeWays title="Three ways to get it done" options={[{ name: 'Do it yourself', good: ['Cheapest at first'], bad: ['Takes a weekend', 'Easy to get wrong'] }, { name: 'A friend who knows', good: ['Friendly'], bad: ['No guarantee', 'Hard to say no to'] }, { name: 'Us', good: ['Fixed price', 'Written guarantee'], bad: ['Costs more than DIY'], pick: true }]} />`, String.raw`
export function CompareThreeWays({ title = 'Three ways to get it done', options = [] }: { title?: string; options?: { name: string; good: string[]; bad: string[]; pick?: boolean }[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><div className="mt-12 grid gap-5 md:grid-cols-3">{options.map(o => <section key={o.name} className={cn('relative rounded-2xl border p-6', o.pick ? 'border-2 border-foreground bg-card' : 'border-border')}>{o.pick && <span className="absolute -top-3 left-6 rounded-full bg-foreground px-3 py-0.5 text-xs text-background">We suggest</span>}<h3 className="font-display text-2xl text-foreground">{o.name}</h3><ul className="mt-5 space-y-2">{o.good.map(g => <li key={g} className="flex gap-2.5 text-sm text-foreground"><IcCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{g}</li>)}{o.bad.map(g => <li key={g} className="flex gap-2.5 text-sm text-muted-foreground"><IcMinus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{g}</li>)}</ul></section>)}</div></MoreWrap>
  )
}`),
  cp('CompareSwitchingFrom', 'moving over from what you use now', 'A table that maps what someone does today to where it lives with you, to make switching feel easy.', `<CompareSwitchingFrom title="Coming from a notebook?" rows={[{ from: 'The page of customer names', to: 'Customers, with their history' }, { from: 'Tick marks for each delivery', to: 'One tap a day' }, { from: 'Adding up at month end', to: 'Bills made for you' }]} />`, String.raw`
export function CompareSwitchingFrom({ title = 'Coming from a notebook?', rows = [], fromLabel = 'What you do now', toLabel = 'Where it goes' }: { title?: string; rows?: { from: string; to: string }[]; fromLabel?: string; toLabel?: string }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 overflow-hidden rounded-2xl border border-border"><div className="grid grid-cols-[1fr_2rem_1fr] bg-muted/60 px-6 py-3 text-xs text-muted-foreground md:grid-cols-[1fr_3rem_1fr]"><span>{fromLabel}</span><span /><span>{toLabel}</span></div>{rows.map(r => <div key={r.from} className="grid grid-cols-[1fr_2rem_1fr] items-center border-t border-border px-6 py-4 md:grid-cols-[1fr_3rem_1fr]"><span className="text-sm text-muted-foreground">{r.from}</span><IcArrowRight className="h-4 w-4 text-primary" aria-label="becomes" /><span className="text-sm text-foreground">{r.to}</span></div>)}</div></MoreWrap>
  )
}`, 7),
  cp('CompareGreatIfNotIf', 'great if, not for you if', 'Two honest lists: who it is great for and who it is not for, which builds trust.', `<CompareGreatIfNotIf title="Is this right for you?" great={['You have between 20 and 500 customers', 'You bill monthly for what each person took', 'You want it running this week']} not={['You need a custom accounting system', 'You have more than 50 staff']} />`, String.raw`
export function CompareGreatIfNotIf({ title = 'Is this right for you?', great = [], not = [] }: { title?: string; great?: string[]; not?: string[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><div className="mx-auto mt-12 grid max-w-4xl gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-2"><section className="bg-card p-8"><h3 className="flex items-center gap-2 font-display text-2xl text-foreground"><IcCheckCircle2 className="h-6 w-6 text-primary" aria-hidden="true" />Great if</h3><ul className="mt-5 space-y-3">{great.map(g => <li key={g} className="text-base text-foreground">{g}</li>)}</ul></section><section className="bg-card p-8"><h3 className="flex items-center gap-2 font-display text-2xl text-foreground"><IcXCircle className="h-6 w-6 text-muted-foreground" aria-hidden="true" />Not for you if</h3><ul className="mt-5 space-y-3">{not.map(g => <li key={g} className="text-base text-muted-foreground">{g}</li>)}</ul></section></div></MoreWrap>
  )
}`, 7),
]

const ig = mk('Integrations', 'Connects')
export const INTEGRATIONS_MORE: Piece[] = [
  ig('ConnectsByCategory', 'apps sorted under tabs', 'The tools you work with grouped under category tabs, each with a line of what it does.', `<ConnectsByCategory title="Works with the tools you use" groups={[{ name: 'Payments', apps: [{ name: 'Razorpay', does: 'Cards and UPI' }, { name: 'Stripe', does: 'Cards worldwide' }] }, { name: 'Messages', apps: [{ name: 'WhatsApp', does: 'Reminders' }, { name: 'Gmail', does: 'Email replies' }] }, { name: 'Records', apps: [{ name: 'Google Sheets', does: 'A copy of every enquiry' }, { name: 'Tally', does: 'Accounts export' }] }]} />`, String.raw`
export function ConnectsByCategory({ title = 'Works with the tools you use', groups = [] }: { title?: string; groups?: { name: string; apps: { name: string; does: string }[] }[] }) {
  const [on, setOn] = useState(0)
  return (
    <MoreWrap><MoreHead title={title} center /><div role="tablist" className="mt-8 flex justify-center gap-2">{groups.map((g, i) => <button key={g.name} type="button" role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={cn('h-10 rounded-full border px-5 text-sm transition-colors FOCUS', i === on ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground hover:bg-muted')}>{g.name}</button>)}</div><ul role="tabpanel" className="mx-auto mt-8 grid max-w-3xl gap-3 sm:grid-cols-2">{(groups[on]?.apps ?? []).map(a => <li key={a.name} className="flex items-center gap-4 rounded-xl border border-border bg-card p-4"><span className="flex h-11 w-11 items-center justify-center rounded-lg bg-muted font-display text-lg text-foreground">{a.name[0]}</span><span><span className="block text-sm font-medium text-foreground">{a.name}</span><span className="block text-sm text-muted-foreground">{a.does}</span></span></li>)}</ul></MoreWrap>
  )
}`),
  ig('ConnectsThreeSteps', 'connect, choose, done', 'Three steps with arrows between them that explain how a connection is made in plain words.', `<ConnectsThreeSteps title="Connecting takes a minute" steps={[{ title: 'Press connect', text: 'Sign in to the tool you already use.' }, { title: 'Choose what to share', text: 'Pick what goes across, nothing else does.' }, { title: 'It just works', text: 'New bookings appear there on their own.' }]} />`, String.raw`
export function ConnectsThreeSteps({ title = 'Connecting takes a minute', steps = [] }: { title?: string; steps?: { title: string; text: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><ol className="mt-12 flex flex-col items-stretch gap-4 md:flex-row md:items-start">{steps.map((s, i) => <li key={s.title} className="flex flex-1 flex-col items-center gap-4 md:flex-row md:items-start"><div className="flex-1 rounded-2xl border border-border bg-card p-6 text-center md:text-left"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground font-mono text-sm text-background max-md:mx-auto">{i + 1}</span><h3 className="mt-4 font-display text-xl text-foreground">{s.title}</h3><p className="mt-1 text-sm text-muted-foreground">{s.text}</p></div>{i < steps.length - 1 && <IcArrowRight className="h-5 w-5 shrink-0 rotate-90 text-muted-foreground md:mt-12 md:rotate-0" aria-hidden="true" />}</li>)}</ol></MoreWrap>
  )
}`, 7),
  ig('ConnectsSearchList', 'search for your tool', 'A search box above a long list of tools that narrows as you type and shows a message if yours is missing.', `<ConnectsSearchList title="Find your tool" apps={['Google Sheets', 'Google Calendar', 'WhatsApp', 'Razorpay', 'Stripe', 'Tally', 'Zoho Books', 'Mailchimp', 'Slack', 'Notion']} />`, String.raw`
export function ConnectsSearchList({ title = 'Find your tool', apps = [] }: { title?: string; apps?: string[] }) {
  const [q, setQ] = useState('')
  const found = apps.filter(a => a.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <MoreWrap><div className="mx-auto max-w-2xl"><MoreHead title={title} center /><label className="relative mt-8 block"><span className="sr-only">Search tools</span><IcSearch className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search tools" className="h-14 w-full rounded-xl border border-border bg-background pl-12 pr-4 text-base text-foreground placeholder:text-muted-foreground FOCUS" /></label><ul className="mt-4 flex flex-wrap gap-2" aria-live="polite">{found.map(a => <li key={a} className="rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground">{a}</li>)}</ul>{!found.length && <p className="mt-4 text-sm text-muted-foreground">We do not have that one yet. Tell us and we will look at it.</p>}</div></MoreWrap>
  )
}`),
  ig('ConnectsFlow', 'from where it starts to where it ends up', 'Boxes joined by arrows that show where information starts, what happens to it and where it ends up.', `<ConnectsFlow title="What happens when someone books" nodes={[{ label: 'Customer books', sub: 'On your page' }, { label: 'We save it', sub: 'In your records' }, { label: 'Reminder sent', sub: 'By WhatsApp' }, { label: 'Added to your calendar', sub: 'Google Calendar' }]} />`, String.raw`
export function ConnectsFlow({ title = 'What happens when someone books', nodes = [] }: { title?: string; nodes?: { label: string; sub?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><ol className="mt-12 grid gap-3 md:grid-cols-[repeat(7,auto)] md:items-center md:justify-center">{nodes.map((n, i) => <React.Fragment key={n.label}><li className="rounded-xl border border-border bg-card px-5 py-4 text-center md:min-w-[9rem]"><p className="text-sm font-medium text-foreground">{n.label}</p>{n.sub && <p className="text-xs text-muted-foreground">{n.sub}</p>}</li>{i < nodes.length - 1 && <li aria-hidden="true" className="flex justify-center text-muted-foreground"><IcArrowRight className="h-5 w-5 rotate-90 md:rotate-0" /></li>}</React.Fragment>)}</ol></MoreWrap>
  )
}`, 8),
  ig('ConnectsHub', 'one in the middle, others around it', 'Your name in a circle at the centre with the tools it connects to placed around it on thin lines.', `<ConnectsHub center="Your business" around={['WhatsApp', 'Sheets', 'Razorpay', 'Calendar', 'Email', 'Tally']} />`, String.raw`
export function ConnectsHub({ center = 'Your business', around = [] }: { center?: string; around?: string[] }) {
  const n = Math.max(1, around.length)
  return (
    <MoreWrap><div className="relative mx-auto aspect-square w-full max-w-md"><svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden="true">{around.map((_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return <line key={i} x1="100" y1="100" x2={100 + Math.cos(a) * 78} y2={100 + Math.sin(a) * 78} className="stroke-border" strokeWidth="1" /> })}</svg><div className="absolute left-1/2 top-1/2 flex h-24 w-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-foreground p-2 text-center text-sm font-medium text-background">{center}</div>{around.map((a, i) => { const ang = (i / n) * 2 * Math.PI - Math.PI / 2; return <span key={a} className="absolute flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card p-1 text-center text-xs text-foreground" style={{ left: 50 + Math.cos(ang) * 39 + '%', top: 50 + Math.sin(ang) * 39 + '%' }}>{a}</span> })}</div></MoreWrap>
  )
}`, 8),
  ig('ConnectsRowsByType', 'a row of names for each kind', 'Rows of tool names, one row for each kind of job, with the kind as a small heading to the left.', `<ConnectsRowsByType rows={[{ kind: 'Take payments', apps: ['Razorpay', 'Stripe', 'PayPal', 'UPI'] }, { kind: 'Send messages', apps: ['WhatsApp', 'SMS', 'Email'] }, { kind: 'Keep records', apps: ['Google Sheets', 'Tally', 'Zoho Books'] }]} />`, String.raw`
export function ConnectsRowsByType({ rows = [] }: { rows?: { kind: string; apps: string[] }[] }) {
  return (
    <MoreWrap className="py-12 md:py-16"><ul className="divide-y divide-border border-y border-border">{rows.map(r => <li key={r.kind} className="grid gap-3 py-6 md:grid-cols-[12rem_1fr] md:items-center"><span className="font-mono text-xs text-muted-foreground">{r.kind}</span><span className="flex flex-wrap gap-x-8 gap-y-2">{r.apps.map(a => <span key={a} className="font-display text-2xl text-foreground">{a}</span>)}</span></li>)}</ul></MoreWrap>
  )
}`, 6),
  ig('ConnectsRequest', 'do not see yours? ask for it', 'A short form for asking for a tool that is not there, with a thank you once it is sent.', `<ConnectsRequest title="Do not see your tool?" />`, String.raw`
export function ConnectsRequest({ title = 'Do not see your tool?', text = 'Tell us which one and we will tell you if it can be done.', onSend }: { title?: string; text?: string; onSend?: (v: { tool: string; email: string }) => void }) {
  const [tool, setTool] = useState(''); const [email, setEmail] = useState(''); const [done, setDone] = useState(false)
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-8 md:p-10"><h2 className="font-display text-3xl text-foreground">{title}</h2><p className="mt-2 text-base text-muted-foreground">{text}</p>{done ? <p role="status" className="mt-6 flex items-center gap-2 text-foreground"><IcCheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />Thank you. We will write back.</p> : <form onSubmit={e => { e.preventDefault(); setDone(true); onSend?.({ tool, email }) }} className="mt-6 space-y-3"><input value={tool} onChange={e => setTool(e.target.value)} required placeholder="Which tool?" aria-label="Which tool" className="${FIELD}" /><input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="Your email" aria-label="Your email" className="${FIELD}" /><button type="submit" className="${BTN} w-full">Ask for it</button></form>}</div></MoreWrap>
  )
}`, 6),
  ig('ConnectsStatusBoard', 'what is connected and what needs you', 'A list of connected tools with a status for each: working, needs sign-in again or not connected.', `<ConnectsStatusBoard title="Your connections" items={[{ name: 'WhatsApp', state: 'ok', note: 'Last message 4 minutes ago' }, { name: 'Google Sheets', state: 'ok', note: 'Last row added today' }, { name: 'Razorpay', state: 'attention', note: 'Sign in again to keep taking payments' }, { name: 'Tally', state: 'off', note: 'Not connected' }]} />`, String.raw`
export function ConnectsStatusBoard({ title = 'Your connections', items = [] }: { title?: string; items?: { name: string; state: 'ok' | 'attention' | 'off'; note?: string }[] }) {
  const tone = { ok: ['bg-primary/10 text-primary', 'Working'], attention: ['bg-destructive/10 text-destructive', 'Needs you'], off: ['bg-muted text-muted-foreground', 'Off'] } as const
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto max-w-3xl"><h2 className="font-display text-3xl text-foreground">{title}</h2><ul className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card">{items.map(i => <li key={i.name} className="flex flex-wrap items-center gap-4 px-5 py-4"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted font-display text-lg text-foreground">{i.name[0]}</span><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-foreground">{i.name}</span><span className="block text-sm text-muted-foreground">{i.note}</span></span><span className={cn('rounded-md px-2.5 py-1 text-xs', tone[i.state][0])}>{tone[i.state][1]}</span>{i.state !== 'ok' && <a href="#fix" className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted FOCUS">{i.state === 'off' ? 'Connect' : 'Fix it'}</a>}</li>)}</ul></div></MoreWrap>
  )
}`, 7, ['saas']),
]

const tl = mk('Timeline and history', 'Timeline')
export const TIMELINES: Piece[] = [
  tl('TimelineYearsAcross', 'years left to right', 'A line across the page with the years on it and what happened each year below.', `<TimelineYearsAcross title="Our story" events={[{ year: '2012', text: 'One stand, one toolbox.' }, { year: '2016', text: 'First proper workshop.' }, { year: '2020', text: 'Free pickup and drop.' }, { year: '2024', text: 'Second workshop in Kothrud.' }]} />`, String.raw`
export function TimelineYearsAcross({ title = 'Our story', events = [] }: { title?: string; events?: { year: string; text: string }[] }) {
  return (
    <MoreWrap className="overflow-hidden"><MoreHead title={title} /><ol className="relative mt-14 grid gap-10 border-t border-foreground pt-8 md:grid-flow-col md:auto-cols-fr md:gap-6">{events.map(e => <li key={e.year} className="relative"><span aria-hidden="true" className="absolute -top-[2.4rem] left-0 h-3 w-3 rounded-full border-2 border-foreground bg-background" /><p className="font-display text-4xl tabular-nums text-foreground">{e.year}</p><p className="mt-2 max-w-[14rem] text-sm leading-relaxed text-muted-foreground">{e.text}</p></li>)}</ol></MoreWrap>
  )
}`),
  tl('TimelineLeftRight', 'alternating sides of a centre line', 'Events placed on alternate sides of a line down the middle of the page, each with a year.', `<TimelineLeftRight title="How we got here" events={[{ year: '2012', title: 'The first stand', text: 'A toolbox and a lot of patience.' }, { year: '2016', title: 'A real workshop', text: 'Four mechanics and a waiting area.' }, { year: '2020', title: 'We came to you', text: 'Free pickup and drop began.' }]} />`, String.raw`
export function TimelineLeftRight({ title = 'How we got here', events = [] }: { title?: string; events?: { year: string; title: string; text?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><ol className="relative mx-auto mt-14 max-w-3xl"><span aria-hidden="true" className="absolute bottom-0 left-4 top-0 w-px bg-border md:left-1/2" />{events.map((e, i) => <li key={e.year} className={cn('relative pb-12 pl-12 md:w-1/2 md:pl-0', i % 2 === 0 ? 'md:pr-12 md:text-right' : 'md:ml-auto md:pl-12')}><span aria-hidden="true" className={cn('absolute top-1.5 h-3 w-3 rounded-full bg-primary left-[0.625rem]', i % 2 === 0 ? 'md:left-auto md:-right-1.5' : 'md:-left-1.5')} /><p className="font-mono text-sm text-primary">{e.year}</p><h3 className="mt-1 font-display text-2xl text-foreground">{e.title}</h3><p className="mt-1 text-base text-muted-foreground">{e.text}</p></li>)}</ol></MoreWrap>
  )
}`, 9),
  tl('TimelineYearList', 'a short list of years', 'Years in a plain list with a single line each, for a short company history.', `<TimelineYearList title="A short history" rows={[{ year: '2012', text: 'Opened with one stand.' }, { year: '2016', text: 'Moved into the workshop.' }, { year: '2020', text: 'Began free pickup and drop.' }, { year: '2024', text: 'Opened in Kothrud.' }]} />`, String.raw`
export function TimelineYearList({ title = 'A short history', rows = [] }: { title?: string; rows?: { year: string; text: string }[] }) {
  return (
    <MoreWrap><div className="grid gap-10 md:grid-cols-12"><MoreHead title={title} className="md:col-span-4" /><ul className="divide-y divide-border border-y border-border md:col-span-8">{rows.map(r => <li key={r.year} className="grid grid-cols-[5rem_1fr] items-baseline gap-4 py-5"><span className="font-display text-3xl tabular-nums text-muted-foreground">{r.year}</span><span className="text-lg text-foreground">{r.text}</span></li>)}</ul></div></MoreWrap>
  )
}`, 6),
  tl('TimelineNowNextLater', 'now, next and later', 'Three columns that say what is being done now, what comes next and what is planned for later.', `<TimelineNowNextLater title="What we are working on" columns={[{ name: 'Now', items: ['Faster booking page', 'Reminders by WhatsApp'] }, { name: 'Next', items: ['Monthly bills for regulars', 'A simple loyalty card'] }, { name: 'Later', items: ['Marathi and Hindi pages', 'Gift vouchers'] }]} />`, String.raw`
export function TimelineNowNextLater({ title = 'What we are working on', columns = [] }: { title?: string; columns?: { name: string; items: string[] }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid gap-5 md:grid-cols-3">{columns.map((c, i) => <section key={c.name} className={cn('rounded-2xl border p-6', i === 0 ? 'border-foreground bg-card' : 'border-border')}><h3 className="flex items-center gap-2 font-display text-2xl text-foreground"><span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-full', i === 0 ? 'bg-primary' : i === 1 ? 'bg-foreground' : 'bg-border')} />{c.name}</h3><ul className="mt-4 space-y-3">{c.items.map(x => <li key={x} className="rounded-lg bg-muted/60 px-4 py-3 text-sm text-foreground">{x}</li>)}</ul></section>)}</div></MoreWrap>
  )
}`, 8),
  tl('TimelineDayByDay', 'what happens on which day', 'The days of a job laid out as steps: what happens on day one, day three and day ten.', `<TimelineDayByDay title="Your kitchen, day by day" days={[{ day: 'Day 1', text: 'We measure and agree the plan.' }, { day: 'Day 3', text: 'Old units come out, fittings are marked.' }, { day: 'Day 7', text: 'New units go in.' }, { day: 'Day 10', text: 'Final touches and a walk-through.' }]} />`, String.raw`
export function TimelineDayByDay({ title = 'Your kitchen, day by day', days = [] }: { title?: string; days?: { day: string; text: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><ol className="mt-12 space-y-0">{days.map((d, i) => <li key={d.day} className="grid grid-cols-[5.5rem_1fr] gap-6"><span className="relative pb-10 text-right"><span className="font-mono text-sm text-primary">{d.day}</span>{i < days.length - 1 && <span aria-hidden="true" className="absolute -right-3 top-6 h-full w-px bg-border" />}<span aria-hidden="true" className="absolute -right-[0.9rem] top-1.5 h-2 w-2 rounded-full bg-primary" /></span><span className="pb-10 text-lg text-foreground">{d.text}</span></li>)}</ol></MoreWrap>
  )
}`, 7),
  tl('TimelineMilestoneBars', 'milestones with how far along each is', 'A list of milestones each with a bar for how complete it is and a date for when it should be done.', `<TimelineMilestoneBars title="Progress on the new workshop" items={[{ name: 'Building approved', done: 100, due: 'January' }, { name: 'Walls and roof', done: 85, due: 'March' }, { name: 'Fitting out', done: 30, due: 'May' }, { name: 'Opening day', done: 0, due: 'June' }]} />`, String.raw`
export function TimelineMilestoneBars({ title = 'Progress on the new workshop', items = [] }: { title?: string; items?: { name: string; done: number; due: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><ul className="mt-10 space-y-6">{items.map(i => <li key={i.name}><div className="mb-2 flex items-baseline justify-between gap-4"><span className="text-base text-foreground">{i.name}</span><span className="text-sm text-muted-foreground">{i.done === 100 ? 'Done' : i.done + '% · due ' + i.due}</span></div><div role="progressbar" aria-valuenow={i.done} aria-valuemin={0} aria-valuemax={100} aria-label={i.name} className="h-2.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', i.done === 100 ? 'bg-primary' : 'bg-foreground')} style={{ width: i.done + '%' }} /></div></li>)}</ul></MoreWrap>
  )
}`, 7),
  tl('TimelineDotsPlain', 'a plain vertical line with dots', 'The simplest timeline: a thin vertical line, a dot for each event, the date and the line of text.', `<TimelineDotsPlain events={[{ when: 'March 2026', text: 'Second workshop opened' }, { when: 'November 2025', text: 'Free pickup extended to 15 km' }, { when: 'June 2025', text: 'Online booking launched' }]} />`, String.raw`
export function TimelineDotsPlain({ events = [] }: { events?: { when: string; text: string }[] }) {
  return (
    <ol className="relative mx-auto max-w-md border-l border-border pl-8">{events.map(e => <li key={e.text} className="relative pb-8 last:pb-0"><span aria-hidden="true" className="absolute -left-[2.4rem] top-1.5 h-3 w-3 rounded-full border-2 border-background bg-primary ring-1 ring-border" /><p className="text-xs text-muted-foreground">{e.when}</p><p className="mt-0.5 text-base text-foreground">{e.text}</p></li>)}</ol>
  )
}`, 5),
  tl('TimelinePhotoYears', 'a picture for each year', 'Years down the page each with a picture on one side and a few words on the other.', `<TimelinePhotoYears title="Through the years" items={[{ image: 'sample-0', year: '2012', text: 'The first stand outside the old market.' }, { image: 'sample-1', year: '2016', text: 'Our first workshop, with a waiting area.' }, { image: 'sample-2', year: '2024', text: 'Two workshops and a team of twelve.' }]} />`, String.raw`
export function TimelinePhotoYears({ title = 'Through the years', items = [] }: { title?: string; items?: { year: string; text: string; image?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-12 space-y-12">{items.map((it, i) => <div key={it.year} className="grid items-center gap-6 md:grid-cols-12 md:gap-12"><div className={cn('aspect-[4/3] overflow-hidden rounded-2xl bg-muted md:col-span-6', i % 2 === 1 && 'md:order-2')}>{it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}</div><div className="md:col-span-6"><p className="font-display text-6xl tabular-nums text-muted-foreground/50">{it.year}</p><p className="mt-2 text-xl leading-relaxed text-foreground">{it.text}</p></div></div>)}</div></MoreWrap>
  )
}`, 8),
]

const vs = mk('Maps and visit', 'Visit')
export const VISIT: Piece[] = [
  vs('VisitMapPanel', 'a map space with the address beside it', 'A space for a map with a pin, and a card beside it with the address, the hours and a directions link.', `<VisitMapPanel title="Find the workshop" address="Shop 4, Lane 2, Baner, Pune 411045" hours="Mon to Sat, 9 am to 7 pm" phone="+91 98765 43210" />`, String.raw`
export function VisitMapPanel({ title = 'Find the workshop', address = 'Shop 4, Lane 2, Baner, Pune 411045', hours = 'Mon to Sat, 9 am to 7 pm', phone, mapHref }: { title?: string; address?: string; hours?: string; phone?: string; mapHref?: string }) {
  const href = mapHref ?? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)
  return (
    <MoreWrap><div className="grid overflow-hidden rounded-2xl border border-border md:grid-cols-12"><div className="relative min-h-[18rem] bg-muted md:col-span-7"><svg viewBox="0 0 200 120" className="absolute inset-0 h-full w-full text-border" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40 H200 M0 80 H200 M50 0 V120 M130 0 V120" stroke="currentColor" strokeWidth="2" fill="none" /><path d="M0 100 L70 60 L200 20" stroke="currentColor" strokeWidth="5" fill="none" /></svg><span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md"><IcMapPin className="h-6 w-6" aria-hidden="true" /></span></div><div className="flex flex-col justify-center gap-5 bg-card p-8 md:col-span-5 md:p-10"><h2 className="font-display text-3xl text-foreground">{title}</h2><p className="text-base text-foreground">{address}</p><p className="flex items-center gap-2 text-sm text-muted-foreground"><IcClock className="h-4 w-4" aria-hidden="true" />{hours}</p>{phone && <a href={'tel:' + phone.replace(/\s/g, '')} className="flex items-center gap-2 text-sm text-foreground FOCUS"><IcPhone className="h-4 w-4" aria-hidden="true" />{phone}</a>}<a href={href} target="_blank" rel="noopener noreferrer" className="${BTN}">Get directions</a></div></div></MoreWrap>
  )
}`, 9),
  vs('VisitOpenNowHours', 'open now, with today marked', 'A week of opening hours where today is marked, and a line at the top that says if it is open right now.', `<VisitOpenNowHours title="Opening hours" hours={[{ day: 'Monday', open: '09:00', close: '19:00' }, { day: 'Tuesday', open: '09:00', close: '19:00' }, { day: 'Wednesday', open: '09:00', close: '19:00' }, { day: 'Thursday', open: '09:00', close: '19:00' }, { day: 'Friday', open: '09:00', close: '19:00' }, { day: 'Saturday', open: '10:00', close: '17:00' }, { day: 'Sunday', closed: true }]} />`, String.raw`
export function VisitOpenNowHours({ title = 'Opening hours', hours = [] }: { title?: string; hours?: { day: string; open?: string; close?: string; closed?: boolean }[] }) {
  const now = new Date()
  const today = (now.getDay() + 6) % 7
  const cur = hours[today]
  const mins = now.getHours() * 60 + now.getMinutes()
  const m = (t?: string) => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : 0
  const open = !!cur && !cur.closed && mins >= m(cur.open) && mins < m(cur.close)
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6"><h2 className="font-display text-2xl text-foreground">{title}</h2><p className={cn('mt-2 inline-flex items-center gap-2 text-sm', open ? 'text-primary' : 'text-muted-foreground')}><span aria-hidden="true" className={cn('h-2 w-2 rounded-full', open ? 'bg-primary' : 'bg-muted-foreground')} />{open ? 'Open now, until ' + cur?.close : 'Closed right now'}</p><dl className="mt-4 divide-y divide-border">{hours.map((h, i) => <div key={h.day} className={cn('flex justify-between py-2.5 text-sm', i === today && 'font-medium text-foreground')}><dt className={i === today ? 'text-foreground' : 'text-muted-foreground'}>{h.day}{i === today && ' (today)'}</dt><dd className="tabular-nums text-foreground">{h.closed ? 'Closed' : h.open + ' to ' + h.close}</dd></div>)}</dl></div></MoreWrap>
  )
}`, 8),
  vs('VisitBranches', 'several branches, each with a call button', 'A list of branches with the address, today\'s hours and a call and a directions button on each.', `<VisitBranches title="Our branches" branches={[{ name: 'Baner', address: 'Shop 4, Lane 2, Baner', hours: '9 am to 7 pm', phone: '+91 98765 43210' }, { name: 'Kothrud', address: '12 Paud Road, Kothrud', hours: '9 am to 8 pm', phone: '+91 98765 43211' }, { name: 'Hadapsar', address: 'Magarpatta Road', hours: '10 am to 7 pm', phone: '+91 98765 43212' }]} />`, String.raw`
export function VisitBranches({ title = 'Our branches', branches = [] }: { title?: string; branches?: { name: string; address: string; hours: string; phone: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><ul className="mt-10 grid gap-5 md:grid-cols-3">{branches.map(b => <li key={b.name} className="flex flex-col rounded-2xl border border-border bg-card p-6"><h3 className="font-display text-2xl text-foreground">{b.name}</h3><p className="mt-2 flex-1 text-sm text-foreground">{b.address}</p><p className="mt-2 text-sm text-muted-foreground">Today: {b.hours}</p><div className="mt-5 grid grid-cols-2 gap-2"><a href={'tel:' + b.phone.replace(/\s/g, '')} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border text-sm text-foreground transition-colors hover:bg-muted FOCUS"><IcPhone className="h-4 w-4" aria-hidden="true" />Call</a><a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(b.address)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS"><IcNavigation className="h-4 w-4" aria-hidden="true" />Directions</a></div></li>)}</ul></MoreWrap>
  )
}`, 9),
  vs('VisitHowToReach', 'how to get here, by each way', 'Short directions for each way of arriving: by bus, by metro, by car and on foot, with parking noted.', `<VisitHowToReach title="How to reach us" ways={[{ how: 'By bus', text: 'Stop at Baner Phata. We are two minutes on foot.' }, { how: 'By car', text: 'Free parking behind the building, entry from Lane 3.' }, { how: 'On foot', text: 'Opposite the pharmacy, next to the bakery.' }]} />`, String.raw`
export function VisitHowToReach({ title = 'How to reach us', ways = [] }: { title?: string; ways?: { how: string; text: string }[] }) {
  const icon = (h: string) => /bus|train|metro/i.test(h) ? IcNavigation : /car|park|drive/i.test(h) ? IcTruck : IcMapPin
  return (
    <MoreWrap><div className="grid gap-10 md:grid-cols-12"><MoreHead title={title} className="md:col-span-4" /><ul className="divide-y divide-border border-y border-border md:col-span-8">{ways.map(w => { const I = icon(w.how); return <li key={w.how} className="flex gap-5 py-6"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground"><I className="h-5 w-5" /></span><div><h3 className="text-lg font-medium text-foreground">{w.how}</h3><p className="mt-1 text-base text-muted-foreground">{w.text}</p></div></li> })}</ul></div></MoreWrap>
  )
}`, 7),
  vs('VisitAddressCopy', 'the address to copy or open', 'The address set large, with buttons to copy it, open it in maps or share it.', `<VisitAddressCopy address="Shop 4, Lane 2, Baner, Pune 411045" note="Opposite the pharmacy, next to the bakery" />`, String.raw`
export function VisitAddressCopy({ address = 'Shop 4, Lane 2, Baner, Pune 411045', note }: { address?: string; note?: string }) {
  const [done, setDone] = useState(false)
  const b = 'inline-flex h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm text-foreground transition-colors hover:bg-muted FOCUS'
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto max-w-2xl text-center"><IcMapPin className="mx-auto h-8 w-8 text-primary" aria-hidden="true" /><address className="mt-4 font-display text-3xl not-italic leading-snug text-foreground md:text-4xl">{address}</address>{note && <p className="mt-3 text-base text-muted-foreground">{note}</p>}<div className="mt-6 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => { try { navigator.clipboard?.writeText(address) } catch { /* not allowed here */ } setDone(true); setTimeout(() => setDone(false), 1800) }} className={b}>{done ? <IcCheck className="h-4 w-4 text-primary" aria-hidden="true" /> : <IcCopy className="h-4 w-4" aria-hidden="true" />}{done ? 'Copied' : 'Copy address'}</button><a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)} target="_blank" rel="noopener noreferrer" className={b}><IcNavigation className="h-4 w-4" aria-hidden="true" />Open in maps</a></div></div></MoreWrap>
  )
}`, 6),
  vs('VisitOpenBadge', 'a small open-or-closed badge', 'A small badge for the header or the footer that says open now or closed, and when that changes.', `<VisitOpenBadge opens="09:00" closes="19:00" />`, String.raw`
export function VisitOpenBadge({ opens = '09:00', closes = '19:00', days = [1, 2, 3, 4, 5, 6] }: { opens?: string; closes?: string; days?: number[] }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t) }, [])
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const mins = now.getHours() * 60 + now.getMinutes()
  const open = days.includes(now.getDay()) && mins >= m(opens) && mins < m(closes)
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm', open ? 'border-primary/40 bg-primary/5 text-foreground' : 'border-border text-muted-foreground')}><span aria-hidden="true" className={cn('h-2 w-2 rounded-full', open ? 'bg-primary' : 'bg-muted-foreground')} />{open ? 'Open now · closes ' + closes : 'Closed · opens ' + opens}</span>
  )
}`, 4),
  vs('VisitAreaCheck', 'type your PIN to see if we come to you', 'A box for a PIN code that says at once whether the area is served and how soon, or offers to tell you when it is.', `<VisitAreaCheck title="Do we come to you?" served={{ '411045': 'Same day', '411007': 'Next day', '411038': 'Within two days' }} />`, String.raw`
export function VisitAreaCheck({ title = 'Do we come to you?', served = {}, onNotify }: { title?: string; served?: Record<string, string>; onNotify?: (pin: string) => void }) {
  const [pin, setPin] = useState('')
  const full = /^\d{6}$/.test(pin)
  const when = served[pin]
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6"><h2 className="font-display text-2xl text-foreground">{title}</h2><label className="mt-4 block text-sm text-foreground">Your PIN code<input inputMode="numeric" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="411045" className="${FIELD} mt-1.5 tabular-nums tracking-widest" /></label><p role="status" className="mt-4 min-h-[3rem] text-sm">{full && when && <span className="flex items-start gap-2 text-foreground"><IcCheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />Yes. We come to you. Pickup: {when.toLowerCase()}.</span>}{full && !when && <span className="text-muted-foreground">We do not reach {pin} yet. <button type="button" onClick={() => onNotify?.(pin)} className="text-foreground underline underline-offset-4 FOCUS">Tell me when you do</button></span>}</p></div></MoreWrap>
  )
}`, 7, ['website']),
  vs('VisitContactChoices', 'phone, WhatsApp, email and visit', 'Four large ways to reach you, each with an icon, the detail and what to expect, in a row.', `<VisitContactChoices title="Reach us any way you like" items={[{ icon: 'phone', label: 'Call', detail: '+91 98765 43210', note: 'Mon to Sat, 9 am to 7 pm' }, { icon: 'chat', label: 'WhatsApp', detail: 'Message us', note: 'We reply within 10 minutes' }, { icon: 'mail', label: 'Email', detail: 'Write to us', note: 'We reply the same day' }, { icon: 'pin', label: 'Visit', detail: 'Baner, Pune', note: 'No appointment needed' }]} />`, String.raw`
export function VisitContactChoices({ title = 'Reach us any way you like', items = [] }: { title?: string; items?: { icon?: string; label: string; detail: string; note?: string; href?: string }[] }) {
  const icons: Record<string, React.ComponentType<{ className?: string }>> = { phone: IcPhone, chat: IcMessageSquare, mail: IcMail, pin: IcMapPin }
  return (
    <MoreWrap><MoreHead title={title} center /><ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{items.map(it => { const I = icons[it.icon ?? 'phone'] ?? IcPhone; return <li key={it.label}><a href={it.href ?? '#contact'} className="group flex h-full flex-col rounded-2xl border border-border bg-card p-6 transition-colors hover:border-foreground FOCUS"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"><I className="h-5 w-5" /></span><p className="mt-5 font-display text-xl text-foreground">{it.label}</p><p className="mt-1 text-sm text-foreground">{it.detail}</p><p className="mt-auto pt-3 text-xs text-muted-foreground">{it.note}</p></a></li> })}</ul></MoreWrap>
  )
}`, 7),
]
