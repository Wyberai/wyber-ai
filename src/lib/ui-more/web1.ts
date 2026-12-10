import { piece, MARKETING, type Piece, type PieceCategory, type WebKind } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const mk = (category: PieceCategory, prefix: string) => (id: string, label: string, blurb: string, usage: string, source: string, credits = 8, kinds: WebKind[] = ['website']): Piece =>
  piece({ id, label: prefix + ': ' + label, category, kinds, credits, blurb, usage }, source.split('FOCUS').join(FOCUS))
const BTN = 'inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS'
const OUT = 'inline-flex h-11 items-center justify-center rounded-lg border border-border px-5 text-sm text-foreground transition-colors hover:bg-muted FOCUS'
const PEOPLE = `[{ name: 'Asha Rao', role: 'Founder', bio: 'Started the shop in 2012 with one stand and a toolbox.' }, { name: 'Dev Patel', role: 'Head mechanic', bio: 'Twenty years of fixing everything with two wheels.' }, { name: 'Meera Iyer', role: 'Customer care', bio: 'Answers every message the same day.' }, { name: 'Kabir Shah', role: 'Delivery', bio: 'Knows every lane in Baner.' }]`
const TYPE = String.raw`type TmPerson = { name: string; role: string; bio?: string; image?: string }`

const t = mk('Team', 'Team')
export const TEAM: Piece[] = [
  t('TeamPhotoGrid', 'portraits in a row', 'Four portraits in a row with the name and role under each, and a line of bio when you point at one.', `<TeamPhotoGrid title="The people behind it" people={${PEOPLE}} />`, TYPE + String.raw`
export function TeamPhotoGrid({ title = 'The people behind it', description, people = [] }: { title?: string; description?: string; people?: TmPerson[] }) {
  return (
    <MoreWrap><MoreHead title={title} description={description} /><div className="mt-12 grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-4">{people.map(p => <figure key={p.name} tabIndex={0} className="group FOCUS"><div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-muted">{p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center font-display text-5xl text-muted-foreground">{moreInitials(p.name)}</span>}{p.bio && <figcaption className="absolute inset-x-0 bottom-0 translate-y-full bg-foreground/90 p-4 text-sm text-background transition-transform duration-300 group-hover:translate-y-0 group-focus-visible:translate-y-0">{p.bio}</figcaption>}</div><p className="mt-3 text-base font-medium text-foreground">{p.name}</p><p className="text-sm text-muted-foreground">{p.role}</p></figure>)}</div></MoreWrap>
  )
}`),
  t('TeamRows', 'each person on a row', 'One row each with a round picture, the name and role, a few lines about them and a way to reach them.', `<TeamRows title="Meet the team" people={${PEOPLE}} />`, String.raw`
export function TeamRows({ title = 'Meet the team', description, people = [] }: { title?: string; description?: string; people?: TmPerson[] }) {
  return (
    <MoreWrap><div className="grid gap-10 md:grid-cols-12"><MoreHead title={title} description={description} className="md:col-span-4" /><ul className="divide-y divide-border border-y border-border md:col-span-8">{people.map(p => <li key={p.name} className="flex items-start gap-5 py-6"><span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-display text-xl text-foreground">{p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : moreInitials(p.name)}</span><div><p className="text-lg font-medium text-foreground">{p.name}<span className="ml-2 text-sm font-normal text-muted-foreground">{p.role}</span></p><p className="mt-1 text-base leading-relaxed text-muted-foreground">{p.bio}</p></div></li>)}</ul></div></MoreWrap>
  )
}`),
  t('TeamFounderLetter', 'a letter from the founder', 'A portrait beside a short letter in the first person, ending with a signature line.', `<TeamFounderLetter name="Asha Rao" role="Founder" paragraphs={['I opened this shop because a bicycle should be fixed once and fixed well.', 'Every job leaves with a written note of what we did, so you are never guessing.', 'If something is not right, tell me. I read every message.']} />`, String.raw`
export function TeamFounderLetter({ name = 'Asha Rao', role = 'Founder', image, paragraphs = [] }: { name?: string; role?: string; image?: string; paragraphs?: string[] }) {
  return (
    <MoreWrap><div className="grid items-center gap-10 md:grid-cols-12 md:gap-16"><div className="md:col-span-4"><div className="aspect-[4/5] overflow-hidden rounded-2xl bg-muted">{image ? <img src={image} alt={name} className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center font-display text-7xl text-muted-foreground">{moreInitials(name)}</span>}</div></div><div className="md:col-span-8"><div className="space-y-5 font-display text-xl leading-relaxed text-foreground md:text-2xl">{paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div><p className="mt-8 text-base text-foreground"><span className="font-display text-3xl italic">{name}</span><span className="mt-1 block text-sm text-muted-foreground">{role}</span></p></div></div></MoreWrap>
  )
}`, 7),
  t('TeamNameList', 'names set large, with roles', 'Only names, set large in a list, each with the role at the right, for a team that needs no photographs.', `<TeamNameList title="Who we are" people={${PEOPLE}} />`, String.raw`
export function TeamNameList({ title = 'Who we are', people = [] }: { title?: string; people?: TmPerson[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><ul className="mt-10 border-t border-foreground">{people.map(p => <li key={p.name} className="group flex items-baseline justify-between gap-6 border-b border-border py-5 transition-colors hover:bg-muted/50 md:px-3"><span className="font-display text-[clamp(1.75rem,4vw,3.25rem)] leading-tight tracking-tight text-foreground">{p.name}</span><span className="shrink-0 text-sm text-muted-foreground">{p.role}</span></li>)}</ul></MoreWrap>
  )
}`, 6),
  t('TeamByDepartment', 'grouped by what they do', 'People grouped under the work they do, each group with a short heading and a count.', `<TeamByDepartment title="Our team" groups={[{ name: 'Workshop', people: [{ name: 'Dev Patel', role: 'Head mechanic' }, { name: 'Om Verma', role: 'Mechanic' }] }, { name: 'Shop floor', people: [{ name: 'Meera Iyer', role: 'Customer care' }, { name: 'Nina Das', role: 'Sales' }] }, { name: 'On the road', people: [{ name: 'Kabir Shah', role: 'Delivery' }] }]} />`, String.raw`
export function TeamByDepartment({ title = 'Our team', groups = [] }: { title?: string; groups?: { name: string; people: { name: string; role: string }[] }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-12 grid gap-10 md:grid-cols-3">{groups.map(g => <section key={g.name}><h3 className="flex items-baseline justify-between border-b border-foreground pb-3 font-display text-2xl text-foreground">{g.name}<span className="font-mono text-xs text-muted-foreground">{g.people.length}</span></h3><ul className="mt-4 space-y-4">{g.people.map(p => <li key={p.name} className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(p.name)}</span><span className="text-sm"><span className="block text-foreground">{p.name}</span><span className="block text-muted-foreground">{p.role}</span></span></li>)}</ul></section>)}</div></MoreWrap>
  )
}`),
  t('TeamOffsetPortraits', 'two columns, one lower', 'Portraits in two columns with the right one set lower, for a looser, magazine feel.', `<TeamOffsetPortraits title="The faces" people={${PEOPLE}} />`, String.raw`
export function TeamOffsetPortraits({ title = 'The faces', people = [] }: { title?: string; people?: TmPerson[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-12 grid gap-x-10 gap-y-14 sm:grid-cols-2">{people.map((p, i) => <figure key={p.name} className={cn(i % 2 === 1 && 'sm:mt-24')}><div className="aspect-[3/4] overflow-hidden rounded-3xl bg-muted">{p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center font-display text-7xl text-muted-foreground">{moreInitials(p.name)}</span>}</div><figcaption className="mt-4"><p className="font-display text-2xl text-foreground">{p.name}</p><p className="text-sm text-muted-foreground">{p.role}</p></figcaption></figure>)}</div></MoreWrap>
  )
}`),
  t('TeamHiring', 'open roles', 'A heading that says you are hiring and a list of open roles with the place and type of each.', `<TeamHiring title="Join the workshop" text="We are a small team that likes to teach." roles={[{ title: 'Mechanic', where: 'Baner, Pune', type: 'Full time' }, { title: 'Weekend sales help', where: 'Baner, Pune', type: 'Part time' }, { title: 'Delivery rider', where: 'Pune', type: 'Contract' }]} />`, String.raw`
export function TeamHiring({ title = 'Join the workshop', text, roles = [], mail = '#apply' }: { title?: string; text?: string; roles?: { title: string; where: string; type: string; href?: string }[]; mail?: string }) {
  return (
    <MoreWrap><div className="grid gap-10 md:grid-cols-12"><div className="md:col-span-5"><span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary" />We are hiring</span><h2 className="mt-4 font-display text-4xl text-foreground md:text-5xl">{title}</h2>{text && <p className="mt-4 text-base text-muted-foreground">{text}</p>}</div><ul className="divide-y divide-border border-y border-border md:col-span-7">{roles.map(r => <li key={r.title}><a href={r.href ?? mail} className="group flex items-center gap-4 py-5 FOCUS"><span className="flex-1"><span className="block text-lg text-foreground">{r.title}</span><span className="block text-sm text-muted-foreground">{r.where} · {r.type}</span></span><IcArrowUpRight className="h-5 w-5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" /></a></li>)}</ul></div></MoreWrap>
  )
}`, 7),
  t('TeamFavouriteLine', 'what each person likes about the job', 'A card for each person with one thing they like about the work in their own words.', `<TeamFavouriteLine title="Ask them what they love" people={[{ name: 'Dev Patel', role: 'Head mechanic', line: 'Seeing a bike come in rattling and leave silent.' }, { name: 'Meera Iyer', role: 'Customer care', line: 'The thank-you messages on Monday mornings.' }, { name: 'Kabir Shah', role: 'Delivery', line: 'Handing a child their repaired bike.' }]} />`, String.raw`
export function TeamFavouriteLine({ title = 'Ask them what they love', people = [] }: { title?: string; people?: { name: string; role: string; line: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><div className="mt-12 grid gap-5 md:grid-cols-3">{people.map(p => <figure key={p.name} className="flex flex-col rounded-2xl border border-border bg-card p-6"><IcQuote className="h-6 w-6 text-primary" aria-hidden="true" /><blockquote className="mt-4 flex-1 font-display text-2xl leading-snug text-foreground">{p.line}</blockquote><figcaption className="mt-6 flex items-center gap-3 border-t border-border pt-4"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(p.name)}</span><span className="text-sm"><span className="block text-foreground">{p.name}</span><span className="block text-muted-foreground">{p.role}</span></span></figcaption></figure>)}</div></MoreWrap>
  )
}`),
  t('TeamBigCrowd', 'a wall of small circles', 'Many small round faces for a larger team; the name shows when you point at one.', `<TeamBigCrowd title="Forty of us, and counting" names={['Asha Rao', 'Dev Patel', 'Meera Iyer', 'Kabir Shah', 'Nina Das', 'Om Verma', 'Ravi Nair', 'Sana Khan', 'Tara Joshi', 'Uday Kulkarni', 'Vani Rao', 'Yash Mehta', 'Zoya Ali', 'Arun Pillai', 'Bela Shah', 'Chetan Roy']} />`, String.raw`
export function TeamBigCrowd({ title = 'Forty of us, and counting', names = [] }: { title?: string; names?: string[] }) {
  return (
    <MoreWrap><MoreHead title={title} center /><ul className="mx-auto mt-12 flex max-w-3xl flex-wrap justify-center gap-3">{names.map(n => <li key={n} tabIndex={0} className="group relative FOCUS"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-muted text-sm font-medium text-foreground transition-colors group-hover:border-foreground">{moreInitials(n)}</span><span role="tooltip" className="pointer-events-none absolute -top-9 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{n}</span></li>)}</ul></MoreWrap>
  )
}`, 6),
]

const mn = mk('Menus and listings', 'Listing')
const DISHES = `[{ name: 'Paneer lababdar', price: '280', veg: true, note: 'Creamy tomato gravy' }, { name: 'Butter chicken', price: '320', note: 'Slow cooked, mild' }, { name: 'Dal makhani', price: '240', veg: true, note: 'Overnight black lentils' }, { name: 'Laccha paratha', price: '70', veg: true }, { name: 'Mutton rogan josh', price: '420', note: 'Spicy', spicy: true }]`
const DTYPE = String.raw`type LsDish = { name: string; price: string; note?: string; veg?: boolean; spicy?: boolean }`
export const LISTINGS: Piece[] = [
  mn('ListingMenuTabs', 'menu with category tabs', 'Menu items under tabs for each course, with a green or red dot for vegetarian or not and the price.', `<ListingMenuTabs title="The menu" groups={[{ name: 'Mains', items: ${DISHES} }, { name: 'Breads', items: [{ name: 'Butter naan', price: '60', veg: true }, { name: 'Garlic naan', price: '70', veg: true }] }, { name: 'Sweets', items: [{ name: 'Gulab jamun', price: '90', veg: true }] }]} />`, DTYPE + String.raw`
export function ListingMenuTabs({ title = 'The menu', groups = [] }: { title?: string; groups?: { name: string; items: LsDish[] }[] }) {
  const [on, setOn] = useState(0)
  const g = groups[on]
  return (
    <MoreWrap><MoreHead title={title} center /><div role="tablist" className="mt-8 flex justify-center gap-2 overflow-x-auto">{groups.map((x, i) => <button key={x.name} type="button" role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={cn('h-10 shrink-0 rounded-full border px-5 text-sm transition-colors FOCUS', i === on ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground hover:bg-muted')}>{x.name}</button>)}</div>
      {g && <ul role="tabpanel" className="mx-auto mt-10 max-w-2xl divide-y divide-border">{g.items.map(d => <li key={d.name} className="flex items-start gap-4 py-5"><span aria-label={d.veg ? 'Vegetarian' : 'Non vegetarian'} className={cn('mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border-2', d.veg ? 'border-primary' : 'border-destructive')}><span className={cn('h-1.5 w-1.5 rounded-full', d.veg ? 'bg-primary' : 'bg-destructive')} /></span><div className="flex-1"><p className="text-lg text-foreground">{d.name}</p>{d.note && <p className="text-sm text-muted-foreground">{d.note}</p>}</div><p className="font-display text-xl tabular-nums text-foreground">Rs {d.price}</p></li>)}</ul>}</MoreWrap>
  )
}`),
  mn('ListingMenuPhotoCards', 'dishes as photo cards', 'Dishes as cards, each with a picture, a name, a line and a price in the corner.', `<ListingMenuPhotoCards title="Chef's picks" items={${DISHES}} />`, String.raw`
export function ListingMenuPhotoCards({ title = "Chef's picks", items = [] }: { title?: string; items?: (LsDish & { image?: string })[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{items.slice(0, 6).map(d => <article key={d.name} className="overflow-hidden rounded-2xl border border-border bg-card"><div className="relative aspect-[4/3] bg-muted">{d.image && <img src={d.image} alt="" className="h-full w-full object-cover" />}<span className="absolute right-3 top-3 rounded-full bg-background px-3 py-1 text-sm font-medium tabular-nums text-foreground shadow-sm">Rs {d.price}</span></div><div className="p-5"><h3 className="font-display text-xl text-foreground">{d.name}</h3><p className="mt-1 text-sm text-muted-foreground">{d.note}</p></div></article>)}</div></MoreWrap>
  )
}`),
  mn('ListingSpecialsBoard', 'today on a dark board', 'Today\'s specials on a dark board with the date, chalk-like lines and a note on how long they last.', `<ListingSpecialsBoard title="Today's specials" note="Until they run out" items={[{ name: 'Kolhapuri misal', price: '140' }, { name: 'Sol kadhi', price: '60' }, { name: 'Puran poli', price: '90' }]} />`, String.raw`
export function ListingSpecialsBoard({ title = "Today's specials", note, items = [] }: { title?: string; note?: string; items?: { name: string; price: string }[] }) {
  return (
    <MoreWrap><div className="mx-auto max-w-xl rounded-3xl border-8 border-border bg-foreground p-8 text-background md:p-12"><p className="text-center font-mono text-xs opacity-70">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p><h2 className="mt-3 text-center font-display text-4xl md:text-5xl">{title}</h2><ul className="mt-8 space-y-4">{items.map(i => <li key={i.name} className="flex items-baseline gap-3 text-lg"><span>{i.name}</span><span aria-hidden="true" className="flex-1 border-b border-dashed border-background/40" /><span className="tabular-nums">Rs {i.price}</span></li>)}</ul>{note && <p className="mt-8 text-center text-sm opacity-70">{note}</p>}</div></MoreWrap>
  )
}`, 8),
  mn('ListingDietFilter', 'filter by diet', 'Chips for vegetarian, spicy and so on that hide the dishes that do not fit.', `<ListingDietFilter title="Find something you can eat" items={${DISHES}} />`, String.raw`
export function ListingDietFilter({ title = 'Find something you can eat', items = [] }: { title?: string; items?: LsDish[] }) {
  const [f, setF] = useState<string[]>([])
  const flip = (x: string) => setF(a => a.includes(x) ? a.filter(y => y !== x) : [...a, x])
  const shown = items.filter(d => (!f.includes('Vegetarian') || d.veg) && (!f.includes('Not spicy') || !d.spicy))
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filters">{['Vegetarian', 'Not spicy'].map(x => <button key={x} type="button" aria-pressed={f.includes(x)} onClick={() => flip(x)} className={cn('h-9 rounded-full border px-4 text-sm transition-colors FOCUS', f.includes(x) ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted')}>{x}</button>)}</div><ul className="mt-8 grid gap-3 sm:grid-cols-2" aria-live="polite">{shown.map(d => <li key={d.name} className="flex items-baseline justify-between rounded-xl border border-border bg-card px-5 py-4"><span className="text-foreground">{d.name}{d.spicy && <span className="ml-2 text-xs text-destructive">spicy</span>}</span><span className="tabular-nums text-muted-foreground">Rs {d.price}</span></li>)}{shown.length === 0 && <li className="text-sm text-muted-foreground">Nothing fits. Try fewer filters.</li>}</ul></MoreWrap>
  )
}`),
  mn('ListingProperties', 'property cards', 'Property cards with a picture, the price, bedrooms, area and the area of town.', `<ListingProperties title="Homes for sale" items={[{ title: '2 BHK near the river', price: '78 lakh', beds: 2, baths: 2, area: '980 sq ft', where: 'Baner, Pune' }, { title: 'Garden-facing 3 BHK', price: '1.4 crore', beds: 3, baths: 3, area: '1,450 sq ft', where: 'Aundh, Pune' }, { title: 'Studio for rent', price: 'Rs 22,000 a month', beds: 1, baths: 1, area: '520 sq ft', where: 'Kothrud, Pune' }]} />`, String.raw`
export function ListingProperties({ title = 'Homes for sale', items = [] }: { title?: string; items?: { title: string; price: string; beds: number; baths: number; area: string; where: string; image?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid gap-6 md:grid-cols-3">{items.map(p => <a key={p.title} href="#enquire" className="group overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-foreground FOCUS"><div className="aspect-[4/3] bg-muted">{p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</div><div className="p-5"><p className="font-display text-2xl text-foreground">{p.price}</p><h3 className="mt-1 text-base text-foreground">{p.title}</h3><p className="flex items-center gap-1 text-sm text-muted-foreground"><IcMapPin className="h-3.5 w-3.5" aria-hidden="true" />{p.where}</p><p className="mt-4 flex gap-4 border-t border-border pt-4 text-sm text-muted-foreground"><span>{p.beds} bed</span><span>{p.baths} bath</span><span>{p.area}</span></p></div></a>)}</div></MoreWrap>
  )
}`),
  mn('ListingJobs', 'jobs list', 'Open jobs as rows with the place, the kind of work and a way to apply.', `<ListingJobs title="Open roles" jobs={[{ title: 'Store manager', where: 'Pune', type: 'Full time', pay: 'Rs 30,000 to 40,000' }, { title: 'Sales assistant', where: 'Pune', type: 'Part time', pay: 'Rs 12,000' }]} />`, String.raw`
export function ListingJobs({ title = 'Open roles', jobs = [] }: { title?: string; jobs?: { title: string; where: string; type: string; pay?: string; href?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><ul className="mt-10 space-y-3">{jobs.map(j => <li key={j.title} className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-border bg-card px-6 py-5"><div className="min-w-0 flex-1"><h3 className="text-lg font-medium text-foreground">{j.title}</h3><p className="text-sm text-muted-foreground">{j.where} · {j.type}{j.pay ? ' · ' + j.pay : ''}</p></div><a href={j.href ?? '#apply'} className="${OUT} h-10">Apply</a></li>)}</ul></MoreWrap>
  )
}`),
  mn('ListingEvents', 'upcoming events with a date block', 'Events listed with a big day and month block, the title, the time and place, and a book link.', `<ListingEvents title="What is on" events={[{ day: '14', month: 'Mar', title: 'Beginner bike repair class', time: '10 am to 12 pm', where: 'The workshop' }, { day: '21', month: 'Mar', title: 'Sunday group ride', time: '6 am', where: 'Baner Hill' }, { day: '04', month: 'Apr', title: 'Cycle swap meet', time: 'All day', where: 'Community hall' }]} />`, String.raw`
export function ListingEvents({ title = 'What is on', events = [] }: { title?: string; events?: { day: string; month: string; title: string; time: string; where: string; href?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><ul className="mt-10 divide-y divide-border border-y border-border">{events.map(e => <li key={e.title} className="flex items-center gap-5 py-5 md:gap-8"><span className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl bg-foreground text-background"><span className="font-display text-2xl leading-none">{e.day}</span><span className="text-xs">{e.month}</span></span><div className="min-w-0 flex-1"><h3 className="text-lg text-foreground">{e.title}</h3><p className="text-sm text-muted-foreground">{e.time} · {e.where}</p></div><a href={e.href ?? '#book'} className="${OUT} hidden h-10 sm:inline-flex">Book a place</a></li>)}</ul></MoreWrap>
  )
}`),
  mn('ListingCourses', 'courses with length, level and fee', 'Course cards showing how long, what level, the fee and a button to enrol.', `<ListingCourses title="Our courses" courses={[{ title: 'Spoken English', length: '12 weeks', level: 'Beginner', fee: '8,500' }, { title: 'Business writing', length: '6 weeks', level: 'Intermediate', fee: '6,000' }, { title: 'Interview practice', length: '4 weeks', level: 'All levels', fee: '3,500' }]} />`, String.raw`
export function ListingCourses({ title = 'Our courses', courses = [] }: { title?: string; courses?: { title: string; length: string; level: string; fee: string; href?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 grid gap-5 md:grid-cols-3">{courses.map(c => <article key={c.title} className="flex flex-col rounded-2xl border border-border bg-card p-6"><h3 className="font-display text-2xl text-foreground">{c.title}</h3><dl className="mt-5 flex-1 space-y-2 text-sm"><div className="flex justify-between"><dt className="text-muted-foreground">Length</dt><dd className="text-foreground">{c.length}</dd></div><div className="flex justify-between"><dt className="text-muted-foreground">Level</dt><dd className="text-foreground">{c.level}</dd></div></dl><p className="mt-6 font-display text-3xl tabular-nums text-foreground">Rs {c.fee}</p><a href={c.href ?? '#enrol'} className="${BTN} mt-4">Enrol</a></article>)}</div></MoreWrap>
  )
}`),
  mn('ListingShopGrid', 'a shop grid with prices', 'Product tiles with a picture, a name, a price and an Add button that counts what has been added.', `<ListingShopGrid title="In the shop" products={[{ name: 'Bell, steel', price: 250 }, { name: 'Chain oil, 100 ml', price: 180 }, { name: 'Helmet, adult', price: 1400 }, { name: 'Puncture kit', price: 220 }]} />`, String.raw`
export function ListingShopGrid({ title = 'In the shop', products = [], onAdd }: { title?: string; products?: { name: string; price: number; image?: string }[]; onAdd?: (n: string) => void }) {
  const [added, setAdded] = useState<Record<string, number>>({})
  const total = Object.values(added).reduce((n, v) => n + v, 0)
  return (
    <MoreWrap><div className="flex items-end justify-between gap-4"><MoreHead title={title} /><span className="inline-flex items-center gap-2 text-sm text-foreground"><IcShoppingBag className="h-4 w-4" aria-hidden="true" /><span aria-live="polite">{total} in your basket</span></span></div><div className="mt-10 grid grid-cols-2 gap-5 md:grid-cols-4">{products.map(p => <article key={p.name} className="group"><div className="aspect-square overflow-hidden rounded-2xl bg-muted">{p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</div><h3 className="mt-3 text-base text-foreground">{p.name}</h3><div className="mt-1 flex items-center justify-between"><p className="tabular-nums text-muted-foreground">Rs {p.price.toLocaleString()}</p><button type="button" onClick={() => { setAdded(a => ({ ...a, [p.name]: (a[p.name] ?? 0) + 1 })); onAdd?.(p.name) }} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-sm text-foreground transition-colors hover:bg-foreground hover:text-background FOCUS"><IcPlus className="h-3.5 w-3.5" aria-hidden="true" />Add{added[p.name] ? ' (' + added[p.name] + ')' : ''}</button></div></article>)}</div></MoreWrap>
  )
}`, 9),
  mn('ListingServiceIcons', 'services with an icon and a starting price', 'Services in a grid, each with an icon, a line and the price it starts from.', `<ListingServiceIcons title="What we do" services={[{ icon: 'zap', name: 'Electrical repair', text: 'Switches, wiring and fittings.', from: '300' }, { icon: 'shield', name: 'Safety check', text: 'A full report of your home wiring.', from: '1,200' }, { icon: 'home', name: 'New fittings', text: 'Fans, lights and geysers fitted.', from: '500' }, { icon: 'clock', name: 'Emergency call-out', text: 'Within two hours, any day.', from: '800' }]} />`, String.raw`
export function ListingServiceIcons({ title = 'What we do', description, services = [] }: { title?: string; description?: string; services?: { icon?: string; name: string; text: string; from?: string }[] }) {
  const icons: Record<string, React.ComponentType<{ className?: string }>> = { zap: IcZap, shield: IcShieldCheck, home: IcHome, clock: IcClock, truck: IcTruck, leaf: IcLeaf, heart: IcHeart, sparkles: IcSparkles }
  return (
    <MoreWrap><MoreHead title={title} description={description} /><div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2">{services.map(s => { const I = icons[s.icon ?? 'zap'] ?? IcZap; return <div key={s.name} className="flex gap-4 bg-card p-6"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground"><I className="h-5 w-5" /></span><div><h3 className="text-lg font-medium text-foreground">{s.name}</h3><p className="mt-1 text-sm text-muted-foreground">{s.text}</p>{s.from && <p className="mt-3 text-sm text-foreground">From Rs {s.from}</p>}</div></div> })}</div></MoreWrap>
  )
}`),
  mn('ListingDirectory', 'an A to Z directory with search', 'A list of names under letters with a search box above that narrows it as you type.', `<ListingDirectory title="Our partners" names={['Anand Hardware', 'Bright Paints', 'City Tiles', 'Dev Plumbing', 'Evergreen Gardens', 'Fine Furnishings', 'Gupta Electricals', 'Home Decor Studio']} />`, String.raw`
export function ListingDirectory({ title = 'Our partners', names = [] }: { title?: string; names?: string[] }) {
  const [q, setQ] = useState('')
  const shown = names.filter(n => n.toLowerCase().includes(q.trim().toLowerCase())).sort()
  const letters = Array.from(new Set(shown.map(n => n[0].toUpperCase())))
  return (
    <MoreWrap><MoreHead title={title} /><label className="relative mt-8 block max-w-md"><span className="sr-only">Search the list</span><IcSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name" className="h-11 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" /></label><div className="mt-8 space-y-6" aria-live="polite">{letters.map(l => <section key={l} className="grid gap-3 md:grid-cols-[4rem_1fr]"><h3 className="font-display text-3xl text-muted-foreground">{l}</h3><ul className="grid gap-2 sm:grid-cols-2">{shown.filter(n => n[0].toUpperCase() === l).map(n => <li key={n} className="border-b border-border py-2 text-foreground">{n}</li>)}</ul></section>)}{!letters.length && <p className="text-sm text-muted-foreground">No one by that name.</p>}</div></MoreWrap>
  )
}`),
  mn('ListingRooms', 'rooms with what is included', 'Rooms with a picture, what is in them, the price a night and a Reserve link.', `<ListingRooms title="Rooms" rooms={[{ name: 'Garden room', price: '3,200', sleeps: 2, extras: ['Breakfast', 'Wi-Fi', 'Balcony'] }, { name: 'Family suite', price: '5,400', sleeps: 4, extras: ['Breakfast', 'Wi-Fi', 'Kitchenette'] }, { name: 'Courtyard cottage', price: '4,100', sleeps: 3, extras: ['Breakfast', 'Private sit-out'] }]} />`, String.raw`
export function ListingRooms({ title = 'Rooms', rooms = [] }: { title?: string; rooms?: { name: string; price: string; sleeps: number; extras: string[]; image?: string }[] }) {
  return (
    <MoreWrap><MoreHead title={title} /><div className="mt-10 space-y-6">{rooms.map(r => <article key={r.name} className="grid overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-12"><div className="aspect-[16/10] bg-muted md:col-span-5 md:aspect-auto">{r.image && <img src={r.image} alt="" className="h-full w-full object-cover" />}</div><div className="flex flex-col p-6 md:col-span-7 md:p-8"><div className="flex items-baseline justify-between gap-4"><h3 className="font-display text-3xl text-foreground">{r.name}</h3><p className="text-sm text-muted-foreground">Sleeps {r.sleeps}</p></div><ul className="mt-4 flex flex-wrap gap-2">{r.extras.map(e => <li key={e} className="rounded-full bg-muted px-3 py-1 text-xs text-foreground">{e}</li>)}</ul><div className="mt-auto flex items-end justify-between gap-4 pt-6"><p className="font-display text-3xl tabular-nums text-foreground">Rs {r.price}<span className="ml-1 text-sm text-muted-foreground">a night</span></p><a href="#reserve" className="${BTN}">Reserve</a></div></div></article>)}</div></MoreWrap>
  )
}`, 9),
]

const bn = mk('Banners and notices', 'Banner')
export const BANNERS: Piece[] = [
  bn('BannerAnnounceBar', 'slim bar at the very top', 'A thin bar above everything with a short message, a link and a close button.', `<BannerAnnounceBar text="Free pickup this week within 10 km." link="Book a pickup" href="#book" />`, String.raw`
export function BannerAnnounceBar({ text = 'Free pickup this week within 10 km.', link = 'Book a pickup', href = '#book' }: { text?: string; link?: string; href?: string }) {
  const [shown, setShown] = useState(true)
  if (!shown) return null
  return <div className="relative bg-foreground px-10 py-2.5 text-center text-sm text-background">{text} <a href={href} className="ml-1 font-medium underline underline-offset-4 FOCUS">{link}</a><button type="button" aria-label="Close" onClick={() => setShown(false)} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md transition-colors hover:bg-background/15 FOCUS"><IcX className="h-4 w-4" aria-hidden="true" /></button></div>
}`, 5, MARKETING),
  bn('BannerSaleCountdown', 'a sale with days, hours and minutes left', 'A banner for a sale that ends, with a live count of the time left in boxes.', `<BannerSaleCountdown title="Monsoon service offer" text="20% off every full service." hours={52} cta="Book now" />`, String.raw`
export function BannerSaleCountdown({ title = 'Monsoon service offer', text, hours = 52, cta = 'Book now', href = '#book' }: { title?: string; text?: string; hours?: number; cta?: string; href?: string }) {
  const [left, setLeft] = useState(hours * 3600)
  useEffect(() => { const t = setInterval(() => setLeft(s => Math.max(0, s - 1)), 1000); return () => clearInterval(t) }, [])
  const parts = [['Days', Math.floor(left / 86400)], ['Hours', Math.floor((left % 86400) / 3600)], ['Minutes', Math.floor((left % 3600) / 60)], ['Seconds', left % 60]] as const
  return (
    <MoreWrap className="py-10 md:py-14"><div className="grid items-center gap-8 rounded-3xl bg-foreground p-8 text-background md:grid-cols-12 md:p-12"><div className="md:col-span-6"><h2 className="font-display text-3xl md:text-4xl">{title}</h2>{text && <p className="mt-2 text-base opacity-80">{text}</p>}<a href={href} className="mt-6 inline-flex h-11 items-center rounded-lg bg-background px-6 text-sm font-medium text-foreground transition-opacity hover:opacity-90 FOCUS">{cta}</a></div><dl className="grid grid-cols-4 gap-3 md:col-span-6">{parts.map(([l, v]) => <div key={l} className="rounded-xl bg-background/10 py-4 text-center"><dd className="font-display text-3xl tabular-nums">{String(v).padStart(2, '0')}</dd><dt className="mt-1 text-xs opacity-70">{l}</dt></div>)}</dl></div></MoreWrap>
  )
}`, 8, MARKETING),
  bn('BannerFreeDelivery', 'how far from free delivery', 'A bar that says how much more to spend for free delivery and fills as the basket grows.', `<BannerFreeDelivery basket={640} threshold={999} />`, String.raw`
export function BannerFreeDelivery({ basket = 640, threshold = 999, prefix = 'Rs ' }: { basket?: number; threshold?: number; prefix?: string }) {
  const [b, setB] = useState(basket)
  const left = Math.max(0, threshold - b)
  return (
    <div className="max-w-md rounded-2xl border border-border bg-card p-5"><p className="flex items-center gap-2 text-sm text-foreground"><IcTruck className="h-4 w-4" aria-hidden="true" />{left > 0 ? 'Add ' + prefix + left.toLocaleString() + ' more for free delivery' : 'You have free delivery'}</p><div role="progressbar" aria-valuenow={Math.min(100, Math.round((b / threshold) * 100))} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: Math.min(100, (b / threshold) * 100) + '%' }} /></div><button type="button" onClick={() => setB(b + 200)} className="mt-3 text-xs text-muted-foreground underline underline-offset-4 FOCUS">Add a Rs 200 item</button></div>
  )
}`, 6, ['website']),
  bn('BannerNewArrival', 'a wide strip for something new', 'A strip with a small label, a headline and a picture on the right for a new product or season.', `<BannerNewArrival label="New this week" title="The commuter bike is back" text="Light, quiet and ready for the monsoon." cta="See it" />`, String.raw`
export function BannerNewArrival({ label = 'New this week', title = 'The commuter bike is back', text, cta = 'See it', href = '#new', image }: { label?: string; title?: string; text?: string; cta?: string; href?: string; image?: string }) {
  return (
    <MoreWrap className="py-10 md:py-14"><div className="grid overflow-hidden rounded-3xl border border-border bg-card md:grid-cols-2"><div className="flex flex-col justify-center p-8 md:p-12"><span className="w-fit rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">{label}</span><h2 className="mt-4 font-display text-3xl text-foreground md:text-5xl">{title}</h2>{text && <p className="mt-3 text-base text-muted-foreground">{text}</p>}<a href={href} className="${BTN} mt-6 w-fit">{cta}</a></div><div className="min-h-[14rem] bg-muted">{image && <img src={image} alt="" className="h-full w-full object-cover" />}</div></div></MoreWrap>
  )
}`, 8, ['website']),
  bn('BannerClosedDates', 'we are closed on these days', 'A plain notice of the dates the business is closed and when it opens again.', `<BannerClosedDates title="Closed for Diwali" from="1 Nov" to="3 Nov" back="Open again on 4 November, 9 am" />`, String.raw`
export function BannerClosedDates({ title = 'Closed for Diwali', from = '1 Nov', to = '3 Nov', back = 'Open again on 4 November, 9 am' }: { title?: string; from?: string; to?: string; back?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-dashed border-foreground/40 bg-card px-6 py-5"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-foreground"><IcCalendar className="h-6 w-6" aria-hidden="true" /></span><div className="min-w-0 flex-1"><p className="font-display text-xl text-foreground">{title}</p><p className="text-sm text-muted-foreground">{back}</p></div><p className="rounded-lg bg-foreground px-4 py-2 text-sm text-background">{from} to {to}</p></div>
  )
}`, 5),
  bn('BannerGetTheApp', 'get the app', 'A panel inviting people to the app, with two store buttons and a phone shape on the side.', `<BannerGetTheApp title="Book from your phone" text="Faster bookings and reminders in one app." />`, String.raw`
export function BannerGetTheApp({ title = 'Book from your phone', text = 'Faster bookings and reminders in one app.', stores = [{ label: 'Google Play', href: '#play' }, { label: 'App Store', href: '#appstore' }] }: { title?: string; text?: string; stores?: { label: string; href: string }[] }) {
  return (
    <MoreWrap className="py-10 md:py-14"><div className="grid items-center gap-8 overflow-hidden rounded-3xl bg-muted p-8 md:grid-cols-12 md:p-12"><div className="md:col-span-7"><h2 className="font-display text-3xl text-foreground md:text-5xl">{title}</h2><p className="mt-3 text-base text-muted-foreground">{text}</p><div className="mt-6 flex flex-wrap gap-3">{stores.map(s => <a key={s.label} href={s.href} className="inline-flex h-12 items-center gap-2 rounded-xl bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90 FOCUS"><IcDownload className="h-4 w-4" aria-hidden="true" />{s.label}</a>)}</div></div><div aria-hidden="true" className="mx-auto h-40 w-24 rounded-3xl border-4 border-foreground bg-background md:col-span-5 md:h-52 md:w-32"><div className="mx-auto mt-2 h-1 w-8 rounded-full bg-foreground/30" /></div></div></MoreWrap>
  )
}`, 7, MARKETING),
  bn('BannerReferFriend', 'give one, get one', 'A panel that says what a friend gets and what you get, with your link ready to copy.', `<BannerReferFriend give="Rs 200 off their first service" get="Rs 200 off your next one" link="spokeandchain.in/r/asha" />`, String.raw`
export function BannerReferFriend({ give = 'Rs 200 off their first service', get = 'Rs 200 off your next one', link = 'spokeandchain.in/r/asha' }: { give?: string; get?: string; link?: string }) {
  const [done, setDone] = useState(false)
  return (
    <MoreWrap className="py-10 md:py-14"><div className="rounded-3xl border border-border bg-card p-8 md:p-12"><h2 className="font-display text-3xl text-foreground md:text-4xl">Tell a friend. You both get something.</h2><div className="mt-6 grid gap-4 sm:grid-cols-2"><div className="rounded-xl bg-muted p-5"><p className="text-xs text-muted-foreground">They get</p><p className="mt-1 text-base text-foreground">{give}</p></div><div className="rounded-xl bg-muted p-5"><p className="text-xs text-muted-foreground">You get</p><p className="mt-1 text-base text-foreground">{get}</p></div></div><div className="mt-6 flex flex-col gap-3 sm:flex-row"><code className="flex-1 truncate rounded-lg border border-dashed border-foreground/40 px-4 py-3 text-sm text-foreground">{link}</code><button type="button" onClick={() => { try { navigator.clipboard?.writeText(link) } catch { /* not allowed here */ } setDone(true); setTimeout(() => setDone(false), 1800) }} className="${BTN} sm:w-36">{done ? 'Copied' : 'Copy link'}</button></div></div></MoreWrap>
  )
}`, 8, MARKETING),
  bn('BannerCouponTicket', 'a coupon with a tear line', 'A ticket-shaped coupon with the offer on the left, a dashed tear line and the code to copy on the right.', `<BannerCouponTicket offer="15% off your first order" code="WELCOME15" note="Valid till 30 April" />`, String.raw`
export function BannerCouponTicket({ offer = '15% off your first order', code = 'WELCOME15', note = 'Valid till 30 April' }: { offer?: string; code?: string; note?: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="mx-auto flex max-w-xl items-stretch overflow-hidden rounded-2xl border border-foreground bg-background"><div className="flex-1 p-6"><p className="font-display text-2xl text-foreground">{offer}</p><p className="mt-1 text-sm text-muted-foreground">{note}</p></div><span aria-hidden="true" className="relative my-3 border-l-2 border-dashed border-foreground/40"><span className="absolute -left-2.5 -top-5 h-5 w-5 rounded-full bg-muted" /><span className="absolute -bottom-5 -left-2.5 h-5 w-5 rounded-full bg-muted" /></span><button type="button" onClick={() => { try { navigator.clipboard?.writeText(code) } catch { /* not allowed here */ } setDone(true); setTimeout(() => setDone(false), 1800) }} className="flex w-40 flex-col items-center justify-center gap-1 bg-foreground px-4 text-background transition-opacity hover:opacity-90 FOCUS"><span className="font-mono text-lg">{code}</span><span className="text-xs opacity-80">{done ? 'Copied' : 'Tap to copy'}</span></button></div>
  )
}`, 6, ['website']),
  bn('BannerChatCard', 'chat with us', 'A small card that offers to chat, with how fast you usually reply and a button that opens WhatsApp.', `<BannerChatCard name="Meera" reply="We usually reply within 10 minutes" />`, String.raw`
export function BannerChatCard({ name = 'Meera', reply = 'We usually reply within 10 minutes', href = '#whatsapp', cta = 'Chat on WhatsApp' }: { name?: string; reply?: string; href?: string; cta?: string }) {
  return (
    <div className="max-w-xs rounded-2xl border border-border bg-card p-5 shadow-md"><div className="flex items-center gap-3"><span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">{name[0]}<span aria-hidden="true" className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-card bg-primary" /></span><div><p className="text-sm font-medium text-foreground">Hi, I am {name}</p><p className="text-xs text-muted-foreground">{reply}</p></div></div><a href={href} className="${BTN} mt-4 w-full"><IcMessageSquare className="mr-2 h-4 w-4" aria-hidden="true" />{cta}</a></div>
  )
}`, 6, ['website']),
  bn('BannerOneQuestion', 'one question, asked in place', 'A small panel with a single question and its answers as buttons, that thanks you after one press.', `<BannerOneQuestion question="How did you hear about us?" options={['A friend', 'Google', 'Instagram', 'Passing by']} />`, String.raw`
export function BannerOneQuestion({ question = 'How did you hear about us?', options = [], onPick }: { question?: string; options?: string[]; onPick?: (o: string) => void }) {
  const [done, setDone] = useState('')
  return (
    <div className="max-w-md rounded-2xl border border-border bg-card p-6">{done ? <p role="status" className="flex items-center gap-2 text-base text-foreground"><IcCheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />Thank you. That helps a lot.</p> : <><p className="text-base font-medium text-foreground">{question}</p><div className="mt-4 flex flex-wrap gap-2">{options.map(o => <button key={o} type="button" onClick={() => { setDone(o); onPick?.(o) }} className="h-10 rounded-full border border-border px-4 text-sm text-foreground transition-colors hover:bg-foreground hover:text-background FOCUS">{o}</button>)}</div></>}</div>
  )
}`, 5, ['website']),
  bn('BannerBackInStock', 'tell me when it is back', 'A notice for something out of stock with an email box that says it will let you know.', `<BannerBackInStock item="Steel bell" />`, String.raw`
export function BannerBackInStock({ item = 'Steel bell', onNotify }: { item?: string; onNotify?: (email: string) => void }) {
  const [e, setE] = useState(''); const [done, setDone] = useState(false)
  return (
    <div className="max-w-md rounded-2xl border border-border bg-card p-6"><p className="flex items-center gap-2 text-sm text-destructive"><IcAlertTriangle className="h-4 w-4" aria-hidden="true" />{item} is out of stock</p>{done ? <p role="status" className="mt-3 text-sm text-foreground">We will email you the day it is back.</p> : <form onSubmit={ev => { ev.preventDefault(); if (/.+@.+\..+/.test(e)) { setDone(true); onNotify?.(e) } }} className="mt-3 flex gap-2"><input type="email" value={e} onChange={x => setE(x.target.value)} required placeholder="Your email" aria-label="Your email" className="h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" /><button type="submit" className="${BTN}">Tell me</button></form>}</div>
  )
}`, 5, ['website']),
  bn('BannerEventInvite', 'you are invited', 'An invitation with the date, the place and a Yes, No, Maybe answer that thanks you.', `<BannerEventInvite title="Our 10th anniversary open day" when="Saturday 22 March, 4 pm" where="Spoke and Chain, Baner" />`, String.raw`
export function BannerEventInvite({ title = 'Our 10th anniversary open day', when = 'Saturday 22 March, 4 pm', where = 'Spoke and Chain, Baner', onAnswer }: { title?: string; when?: string; where?: string; onAnswer?: (a: string) => void }) {
  const [a, setA] = useState('')
  return (
    <MoreWrap className="py-10 md:py-14"><div className="mx-auto max-w-2xl rounded-3xl border border-foreground bg-card p-8 text-center md:p-12"><p className="font-mono text-xs text-muted-foreground">You are invited</p><h2 className="mt-3 font-display text-3xl text-foreground md:text-5xl">{title}</h2><p className="mt-5 flex items-center justify-center gap-2 text-base text-foreground"><IcCalendar className="h-4 w-4" aria-hidden="true" />{when}</p><p className="mt-1 flex items-center justify-center gap-2 text-base text-muted-foreground"><IcMapPin className="h-4 w-4" aria-hidden="true" />{where}</p><div role="group" aria-label="Will you come?" className="mt-8 flex justify-center gap-2">{['Yes', 'Maybe', 'No'].map(o => <button key={o} type="button" aria-pressed={a === o} onClick={() => { setA(o); onAnswer?.(o) }} className={cn('h-11 min-w-20 rounded-lg border px-5 text-sm transition-colors FOCUS', a === o ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted')}>{o}</button>)}</div><p role="status" className="mt-4 h-5 text-sm text-muted-foreground">{a === 'Yes' ? 'Wonderful, see you there.' : a === 'Maybe' ? 'We hope you can make it.' : a === 'No' ? 'Sorry to miss you.' : ''}</p></div></MoreWrap>
  )
}`, 8, ['website']),
  bn('BannerSeatsLeft', 'seats left in a class or event', 'A panel that shows how many places are left with a bar, turning urgent when few remain.', `<BannerSeatsLeft title="Saturday bike repair class" left={4} of={12} cta="Reserve a seat" />`, String.raw`
export function BannerSeatsLeft({ title = 'Saturday bike repair class', left = 4, of = 12, cta = 'Reserve a seat', href = '#reserve' }: { title?: string; left?: number; of?: number; cta?: string; href?: string }) {
  const taken = Math.max(0, of - left)
  return (
    <div className="max-w-lg rounded-2xl border border-border bg-card p-6"><h3 className="font-display text-2xl text-foreground">{title}</h3><div className="mt-4 flex gap-1" aria-label={left + ' of ' + of + ' seats left'}>{Array.from({ length: of }).map((_, i) => <span key={i} className={cn('h-2.5 flex-1 rounded-sm', i < taken ? 'bg-foreground' : left <= 3 ? 'bg-destructive/30' : 'bg-primary/30')} />)}</div><p className={cn('mt-3 text-sm', left <= 3 ? 'font-medium text-destructive' : 'text-muted-foreground')}>{left === 0 ? 'Full. Join the waiting list.' : 'Only ' + left + ' of ' + of + ' seats left'}</p><a href={href} className="${BTN} mt-4">{left === 0 ? 'Join the waiting list' : cta}</a></div>
  )
}`, 6, ['website']),
]
