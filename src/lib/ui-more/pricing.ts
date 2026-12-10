import { piece, MARKETING, type Piece, type WebKind } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const PLANS = `[{ name: 'Starter', price: '499', note: '/ month', features: ['One location', 'Online bookings', 'Email support'] }, { name: 'Growth', price: '1,499', note: '/ month', highlight: true, features: ['Three locations', 'Reminders by text', 'Reports every week', 'Priority support'] }, { name: 'Scale', price: '3,999', note: '/ month', features: ['Unlimited locations', 'Your own domain', 'A named contact'] }]`
const px = (id: string, label: string, blurb: string, usage: string, source: string, credits = 8, kinds: WebKind[] = MARKETING): Piece =>
  piece({ id, label: 'Pricing: ' + label, category: 'Pricing', kinds, credits, blurb, usage }, source.split('FOCUS').join(FOCUS))

export const PRICING: Piece[] = [
  px('PricingTiersRow', 'ruled columns', 'Three plans side by side in one outlined box, divided by thin vertical lines.', `<PricingTiersRow title="Simple plans" description="Pay monthly. Change or stop whenever you like." plans={${PLANS}} />`, String.raw`
type PxPlan = { name: string; price: string; note?: string; features: string[]; cta?: string; highlight?: boolean }
export function PricingTiersRow({ title = 'Simple plans', description, plans = [], currency = 'Rs ' }: { title?: string; description?: string; plans?: PxPlan[]; currency?: string }) {
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      <div className="mt-12 grid overflow-hidden rounded-2xl border border-border md:grid-cols-3 md:divide-x md:divide-border">
        {plans.map(p => (
          <div key={p.name} className={cn('flex flex-col p-8', p.highlight && 'bg-muted')}>
            <h3 className="text-lg font-medium text-foreground">{p.name}</h3>
            <p className="mt-6 font-display text-5xl tracking-tight text-foreground">{currency}{p.price}<span className="ml-1.5 text-base text-muted-foreground">{p.note}</span></p>
            <ul className="mt-8 flex-1 space-y-3 text-sm text-foreground">{p.features.map(f => <li key={f} className="flex gap-3"><IcCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{f}</li>)}</ul>
            <a href="#contact" className="mt-10 inline-flex h-11 items-center justify-center rounded-lg border border-foreground text-sm font-medium text-foreground transition-colors hover:bg-foreground hover:text-background FOCUS">{p.cta ?? 'Choose ' + p.name}</a>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`),

  px('PricingSelectPlan', 'pick one plan', 'Plans that act like radio buttons; the chosen one is outlined and the button names it.', `<PricingSelectPlan title="Choose your plan" plans={${PLANS}} />`, String.raw`
type PsPlan = { name: string; price: string; note?: string; features: string[] }
export function PricingSelectPlan({ title = 'Choose your plan', description, plans = [], currency = 'Rs ' }: { title?: string; description?: string; plans?: PsPlan[]; currency?: string }) {
  const [on, setOn] = useState(Math.min(1, Math.max(0, plans.length - 1)))
  const cur = plans[on]
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <div role="radiogroup" aria-label={title} className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-3">
        {plans.map((p, i) => (
          <button key={p.name} type="button" role="radio" aria-checked={i === on} onClick={() => setOn(i)} className={cn('rounded-2xl border p-6 text-left transition-colors FOCUS', i === on ? 'border-foreground bg-card' : 'border-border hover:border-foreground/50')}>
            <span className="flex items-center justify-between"><span className="text-base font-medium text-foreground">{p.name}</span><span aria-hidden="true" className={cn('flex h-5 w-5 items-center justify-center rounded-full border', i === on ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{i === on && <IcCheck className="h-3 w-3" />}</span></span>
            <span className="mt-4 block font-display text-3xl text-foreground">{currency}{p.price}<span className="ml-1 text-sm text-muted-foreground">{p.note}</span></span>
            <span className="mt-4 block space-y-1.5 text-sm text-muted-foreground">{p.features.map(f => <span key={f} className="block">{f}</span>)}</span>
          </button>
        ))}
      </div>
      {cur && <div className="mt-8 text-center"><a href="#contact" className="inline-flex h-12 items-center rounded-lg bg-primary px-8 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">Continue with {cur.name}</a></div>}
    </MoreWrap>
  )
}`),

  px('PricingUsageSlider', 'slider that works out the price', 'Drag how much you will use and the monthly price is worked out from the rate.', `<PricingUsageSlider title="Pay for what you use" unit="orders" rate={4} base={299} included={100} max={2000} />`, String.raw`
export function PricingUsageSlider({ title = 'Pay for what you use', description, unit = 'orders', base = 299, included = 100, rate = 4, max = 2000, currency = 'Rs ' }: { title?: string; description?: string; unit?: string; base?: number; included?: number; rate?: number; max?: number; currency?: string }) {
  const [n, setN] = useState(Math.round(max / 4))
  const extra = Math.max(0, n - included)
  const total = base + extra * rate
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <div className="mx-auto mt-12 max-w-2xl rounded-2xl border border-border bg-card p-8">
        <label className="flex items-baseline justify-between text-sm text-foreground" htmlFor="pus-range"><span>How many {unit} a month?</span><span className="font-display text-3xl tabular-nums">{n.toLocaleString()}</span></label>
        <input id="pus-range" type="range" min={0} max={max} step={10} value={n} onChange={e => setN(Number(e.target.value))} className="mt-5 w-full accent-primary" />
        <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-border pt-6 text-sm">
          <div><dt className="text-muted-foreground">Base</dt><dd className="mt-1 text-foreground">{currency}{base.toLocaleString()}</dd></div>
          <div><dt className="text-muted-foreground">Extra {unit}</dt><dd className="mt-1 text-foreground">{extra.toLocaleString()} x {currency}{rate}</dd></div>
          <div><dt className="text-muted-foreground">Each month</dt><dd className="mt-1 font-display text-2xl text-foreground">{currency}{total.toLocaleString()}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">The first {included.toLocaleString()} {unit} are included.</p>
      </div>
    </MoreWrap>
  )
}`),

  px('PricingSingleBig', 'one plan, set large', 'One price shown very large with everything it includes in two columns beside it.', `<PricingSingleBig title="One price, everything included" price="1,999" note="a month" features={['Unlimited bookings', 'Reminders by text and email', 'Your own web address', 'Reports every week', 'Help from a real person', 'Cancel any time']} />`, String.raw`
export function PricingSingleBig({ title = 'One price, everything included', price = '1,999', note = 'a month', features = [], currency = 'Rs ', cta = 'Start now' }: { title?: string; price?: string; note?: string; features?: string[]; currency?: string; cta?: string }) {
  return (
    <MoreWrap>
      <div className="grid items-center gap-12 rounded-3xl border border-border bg-card p-8 md:grid-cols-12 md:p-14">
        <div className="md:col-span-5">
          <h2 className="font-display text-2xl text-foreground md:text-3xl">{title}</h2>
          <p className="mt-8 font-display text-[clamp(3.5rem,9vw,7rem)] leading-none tracking-tight text-foreground">{currency}{price}</p>
          <p className="mt-2 text-base text-muted-foreground">{note}</p>
          <a href="#contact" className="mt-8 inline-flex h-12 items-center rounded-lg bg-primary px-8 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">{cta}</a>
        </div>
        <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 md:col-span-7">
          {features.map(f => <li key={f} className="flex gap-3 text-base text-foreground"><IcCheck className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{f}</li>)}
        </ul>
      </div>
    </MoreWrap>
  )
}`),

  px('PricingServiceList', 'service price list', 'Each service on its own row with a short note, its price at the right and a booking link.', `<PricingServiceList title="Our prices" items={[{ name: 'Haircut', note: '30 minutes', price: '400' }, { name: 'Colour and cut', note: '2 hours', price: '2,200' }, { name: 'Beard trim', note: '15 minutes', price: '200' }]} />`, String.raw`
export function PricingServiceList({ title = 'Our prices', description, items = [], currency = 'Rs ' }: { title?: string; description?: string; items?: { name: string; note?: string; price: string; href?: string }[]; currency?: string }) {
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      <ul className="mt-10 divide-y divide-border border-y border-border">
        {items.map(it => (
          <li key={it.name} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-6">
            <div className="min-w-0 flex-1"><p className="text-lg font-medium text-foreground">{it.name}</p>{it.note && <p className="text-sm text-muted-foreground">{it.note}</p>}</div>
            <p className="font-display text-2xl tabular-nums text-foreground">{currency}{it.price}</p>
            <a href={it.href ?? '#contact'} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border px-4 text-sm text-foreground transition-colors hover:bg-muted FOCUS">Book<IcArrowRight className="h-4 w-4" aria-hidden="true" /></a>
          </li>
        ))}
      </ul>
    </MoreWrap>
  )
}`, 8, ['website']),

  px('PricingTwoCompared', 'two plans, line by line', 'Two plans with every feature on its own row, ticked or crossed for each.', `<PricingTwoCompared title="Free or Pro" a={{ name: 'Free', price: '0' }} b={{ name: 'Pro', price: '799', note: ' / month' }} rows={[{ label: 'Online bookings', a: true, b: true }, { label: 'Text reminders', a: false, b: true }, { label: 'Weekly report', a: false, b: true }, { label: 'Your own address', a: false, b: true }]} />`, String.raw`
type PtPlan = { name: string; price: string; note?: string }
export function PricingTwoCompared({ title = 'Free or Pro', description, a, b, rows = [], currency = 'Rs ' }: { title?: string; description?: string; a: PtPlan; b: PtPlan; rows?: { label: string; a: boolean; b: boolean }[]; currency?: string }) {
  const mark = (v: boolean) => v ? <IcCheck className="mx-auto h-5 w-5 text-primary" aria-label="Included" /> : <IcMinus className="mx-auto h-5 w-5 text-muted-foreground" aria-label="Not included" />
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <div className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-2xl border border-border">
        <div className="grid grid-cols-[1fr_8rem_8rem] items-end border-b border-border bg-muted/50 px-6 py-5 md:grid-cols-[1fr_10rem_10rem]">
          <span className="text-sm text-muted-foreground">What you get</span>
          {[a, b].map(p => <span key={p.name} className="text-center"><span className="block text-sm font-medium text-foreground">{p.name}</span><span className="block font-display text-xl text-foreground">{currency}{p.price}<span className="text-xs text-muted-foreground">{p.note}</span></span></span>)}
        </div>
        {rows.map(r => (
          <div key={r.label} className="grid grid-cols-[1fr_8rem_8rem] items-center border-b border-border px-6 py-4 last:border-b-0 md:grid-cols-[1fr_10rem_10rem]">
            <span className="text-sm text-foreground">{r.label}</span>{mark(r.a)}{mark(r.b)}
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`, 8),

  px('PricingAddOns', 'base price with add-ons', 'A base price and tick boxes for extras; the total changes as you tick.', `<PricingAddOns title="Build your package" base={{ name: 'Wedding photography', price: 25000, note: '6 hours, one photographer' }} addons={[{ name: 'Second photographer', price: 6000 }, { name: 'Printed album', price: 8000 }, { name: 'Drone shots', price: 4000 }]} />`, String.raw`
export function PricingAddOns({ title = 'Build your package', description, base, addons = [], currency = 'Rs ' }: { title?: string; description?: string; base: { name: string; price: number; note?: string }; addons?: { name: string; price: number }[]; currency?: string }) {
  const [picked, setPicked] = useState<string[]>([])
  const total = base.price + addons.filter(a => picked.includes(a.name)).reduce((n, a) => n + a.price, 0)
  const toggle = (n: string) => setPicked(p => p.includes(n) ? p.filter(x => x !== n) : [...p, n])
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      <div className="mt-10 grid gap-8 md:grid-cols-12">
        <div className="space-y-3 md:col-span-8">
          <div className="rounded-xl border border-foreground p-5"><p className="font-medium text-foreground">{base.name}</p>{base.note && <p className="text-sm text-muted-foreground">{base.note}</p>}<p className="mt-2 font-display text-2xl text-foreground">{currency}{base.price.toLocaleString()}</p></div>
          {addons.map(a => (
            <label key={a.name} className={cn('flex cursor-pointer items-center gap-4 rounded-xl border p-5 transition-colors', picked.includes(a.name) ? 'border-primary bg-primary/5' : 'border-border hover:border-foreground/40')}>
              <input type="checkbox" checked={picked.includes(a.name)} onChange={() => toggle(a.name)} className="h-5 w-5 accent-primary" />
              <span className="flex-1 text-foreground">{a.name}</span>
              <span className="tabular-nums text-muted-foreground">+ {currency}{a.price.toLocaleString()}</span>
            </label>
          ))}
        </div>
        <aside className="md:col-span-4"><div className="rounded-2xl bg-foreground p-6 text-background md:sticky md:top-24"><p className="text-sm opacity-80">Your total</p><p className="mt-2 font-display text-4xl tabular-nums" aria-live="polite">{currency}{total.toLocaleString()}</p><a href="#contact" className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-lg bg-background text-sm font-medium text-foreground transition-colors hover:bg-background/90 FOCUS">Ask for this package</a></div></aside>
      </div>
    </MoreWrap>
  )
}`, 9),

  px('PricingGiveAny', 'choose an amount', 'Preset amounts and a box for your own, for donations and tip jars.', `<PricingGiveAny title="Help us feed 200 families" amounts={[250, 500, 1000, 2500]} cta="Give now" />`, String.raw`
export function PricingGiveAny({ title = 'Help us feed 200 families', description, amounts = [250, 500, 1000, 2500], cta = 'Give now', currency = 'Rs ' }: { title?: string; description?: string; amounts?: number[]; cta?: string; currency?: string }) {
  const [amount, setAmount] = useState<number | ''>(amounts[1] ?? amounts[0] ?? '')
  return (
    <MoreWrap>
      <div className="mx-auto max-w-xl rounded-3xl border border-border bg-card p-8 text-center md:p-12">
        <MoreHead title={title} description={description} center />
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {amounts.map(a => <button key={a} type="button" aria-pressed={amount === a} onClick={() => setAmount(a)} className={cn('h-12 rounded-lg border text-sm font-medium tabular-nums transition-colors FOCUS', amount === a ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted')}>{currency}{a.toLocaleString()}</button>)}
        </div>
        <label className="mt-4 flex items-center gap-3 rounded-lg border border-border bg-background px-4 text-left"><span className="text-muted-foreground">{currency}</span><input type="number" min={1} inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value === '' ? '' : Number(e.target.value))} aria-label="Another amount" placeholder="Another amount" className="h-12 w-full bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none" /></label>
        <a href="#give" className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">{cta}{amount ? ' ' + currency + Number(amount).toLocaleString() : ''}</a>
      </div>
    </MoreWrap>
  )
}`, 7, ['website']),

  px('PricingSizePicker', 'sizes with a price each', 'Small, medium and large in a segmented bar; the price and what you get change with it.', `<PricingSizePicker title="Pick a size" sizes={[{ name: 'Small', price: '299', note: 'Feeds 1 or 2' }, { name: 'Medium', price: '549', note: 'Feeds 3 or 4' }, { name: 'Large', price: '899', note: 'Feeds 6' }]} />`, String.raw`
export function PricingSizePicker({ title = 'Pick a size', description, sizes = [], currency = 'Rs ' }: { title?: string; description?: string; sizes?: { name: string; price: string; note?: string }[]; currency?: string }) {
  const [on, setOn] = useState(Math.min(1, Math.max(0, sizes.length - 1)))
  const cur = sizes[on]
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <div className="mx-auto mt-10 max-w-md text-center">
        <div role="tablist" aria-label={title} className="inline-flex rounded-xl border border-border bg-muted p-1">
          {sizes.map((s, i) => <button key={s.name} type="button" role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={cn('h-10 rounded-lg px-6 text-sm transition-colors FOCUS', i === on ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{s.name}</button>)}
        </div>
        {cur && <div className="mt-10" aria-live="polite"><p className="font-display text-7xl tabular-nums text-foreground">{currency}{cur.price}</p><p className="mt-3 text-base text-muted-foreground">{cur.note}</p><a href="#order" className="mt-8 inline-flex h-12 items-center rounded-lg bg-primary px-8 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">Order {cur.name.toLowerCase()}</a></div>}
      </div>
    </MoreWrap>
  )
}`, 7, ['website']),

  px('PricingFeaturedDark', 'one big dark, two small light', 'A large dark plan for the one you want chosen, with two small light plans beside it.', `<PricingFeaturedDark title="Plans" plans={${PLANS}} />`, String.raw`
type PfPlan = { name: string; price: string; note?: string; features: string[]; highlight?: boolean }
export function PricingFeaturedDark({ title = 'Plans', description, plans = [], currency = 'Rs ' }: { title?: string; description?: string; plans?: PfPlan[]; currency?: string }) {
  const star = plans.find(p => p.highlight) ?? plans[0]
  const rest = plans.filter(p => p !== star)
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      <div className="mt-12 grid gap-5 md:grid-cols-12">
        {star && (
          <div className="rounded-3xl bg-foreground p-8 text-background md:col-span-7 md:p-12">
            <p className="text-sm opacity-80">Most chosen</p>
            <h3 className="mt-2 font-display text-3xl">{star.name}</h3>
            <p className="mt-6 font-display text-6xl tabular-nums">{currency}{star.price}<span className="ml-2 text-lg opacity-70">{star.note}</span></p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">{star.features.map(f => <li key={f} className="flex gap-3 text-sm"><IcCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{f}</li>)}</ul>
            <a href="#contact" className="mt-10 inline-flex h-12 items-center rounded-lg bg-background px-8 text-sm font-medium text-foreground transition-colors hover:bg-background/90 FOCUS">Choose {star.name}</a>
          </div>
        )}
        <div className="grid gap-5 md:col-span-5">
          {rest.map(p => (
            <div key={p.name} className="rounded-3xl border border-border bg-card p-7">
              <div className="flex items-baseline justify-between"><h3 className="text-lg font-medium text-foreground">{p.name}</h3><p className="font-display text-2xl tabular-nums text-foreground">{currency}{p.price}<span className="ml-1 text-xs text-muted-foreground">{p.note}</span></p></div>
              <ul className="mt-4 space-y-2 text-sm text-muted-foreground">{p.features.map(f => <li key={f}>{f}</li>)}</ul>
              <a href="#contact" className="mt-5 inline-flex text-sm font-medium text-foreground underline underline-offset-4 FOCUS">Choose {p.name}</a>
            </div>
          ))}
        </div>
      </div>
    </MoreWrap>
  )
}`, 9),

  px('PricingDottedMenu', 'menu with dotted leaders', 'Names and prices joined by a dotted line, in groups, like a printed menu.', `<PricingDottedMenu title="The menu" groups={[{ name: 'Mains', items: [{ name: 'Butter chicken', price: '320' }, { name: 'Paneer lababdar', price: '280' }] }, { name: 'Breads', items: [{ name: 'Butter naan', price: '60' }, { name: 'Laccha paratha', price: '70' }] }]} />`, String.raw`
export function PricingDottedMenu({ title = 'The menu', description, groups = [], currency = 'Rs ' }: { title?: string; description?: string; groups?: { name: string; items: { name: string; price: string; note?: string }[] }[]; currency?: string }) {
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} center />
      <div className="mx-auto mt-12 grid max-w-4xl gap-x-16 gap-y-12 md:grid-cols-2">
        {groups.map(g => (
          <div key={g.name}>
            <h3 className="mb-5 font-display text-2xl text-foreground">{g.name}</h3>
            <ul className="space-y-4">
              {g.items.map(it => (
                <li key={it.name}>
                  <div className="flex items-baseline gap-2"><span className="text-base text-foreground">{it.name}</span><span aria-hidden="true" className="flex-1 border-b border-dotted border-foreground/40" /><span className="tabular-nums text-foreground">{currency}{it.price}</span></div>
                  {it.note && <p className="mt-0.5 text-sm text-muted-foreground">{it.note}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </MoreWrap>
  )
}`, 8, ['website']),

  px('PricingEstimator', 'estimate from choices', 'Pick a service and how many; an estimate appears with an ask for the exact price.', `<PricingEstimator title="Get an estimate" services={[{ name: 'Painting a room', unit: 'rooms', price: 6500 }, { name: 'Deep cleaning', unit: 'hours', price: 600 }, { name: 'Pest control', unit: 'visits', price: 1800 }]} />`, String.raw`
export function PricingEstimator({ title = 'Get an estimate', description, services = [], currency = 'Rs ' }: { title?: string; description?: string; services?: { name: string; unit: string; price: number }[]; currency?: string }) {
  const [i, setI] = useState(0)
  const [n, setN] = useState(1)
  const s = services[i]
  return (
    <MoreWrap>
      <MoreHead title={title} description={description} />
      {s && (
        <div className="mt-10 grid gap-8 rounded-2xl border border-border bg-card p-6 md:grid-cols-12 md:p-10">
          <div className="space-y-6 md:col-span-7">
            <label className="block text-sm text-foreground">What do you need?
              <select value={i} onChange={e => setI(Number(e.target.value))} className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 text-base text-foreground FOCUS">{services.map((x, k) => <option key={x.name} value={k}>{x.name}</option>)}</select>
            </label>
            <div className="text-sm text-foreground">How many {s.unit}?
              <div className="mt-2 inline-flex h-12 items-center rounded-lg border border-border">
                <button type="button" aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))} className="flex h-full w-12 items-center justify-center hover:bg-muted FOCUS"><IcMinus className="h-4 w-4" aria-hidden="true" /></button>
                <span aria-live="polite" className="w-12 text-center tabular-nums">{n}</span>
                <button type="button" aria-label="More" onClick={() => setN(n + 1)} className="flex h-full w-12 items-center justify-center hover:bg-muted FOCUS"><IcPlus className="h-4 w-4" aria-hidden="true" /></button>
              </div>
            </div>
          </div>
          <div className="flex flex-col justify-between rounded-xl bg-muted p-6 md:col-span-5">
            <div><p className="text-sm text-muted-foreground">About</p><p className="mt-1 font-display text-5xl tabular-nums text-foreground">{currency}{(s.price * n).toLocaleString()}</p><p className="mt-2 text-sm text-muted-foreground">{currency}{s.price.toLocaleString()} for each of {s.unit}. The exact price is given after we see the place.</p></div>
            <a href="#contact" className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">Ask for the exact price</a>
          </div>
        </div>
      )}
    </MoreWrap>
  )
}`, 9, ['website']),
]
