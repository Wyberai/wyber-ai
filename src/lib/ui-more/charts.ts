import { piece, PRODUCT, type Piece } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const pad = (inner: string) => `<div className="mx-auto max-w-3xl p-6">${inner}</div>`
const c = (id: string, label: string, blurb: string, usage: string, source: string, credits = 5): Piece =>
  piece({ id, label: 'Chart: ' + label, category: 'Charts', kinds: PRODUCT, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))
const SERIES = `[12, 18, 15, 24, 22, 31, 29, 38, 35, 44, 41, 52]`
const MONTHS = `['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']`
const PARTS = `[{ label: 'Walk-in', value: 46 }, { label: 'Online', value: 31 }, { label: 'Phone', value: 15 }, { label: 'Referral', value: 8 }]`

export const CHARTS: Piece[] = [
  c('ChartLineArea', 'line with shaded area', 'A smooth line over a soft area; point at it to read each value.', `<ChartLineArea title="Orders this year" values={${SERIES}} labels={${MONTHS}} />`, String.raw`
export function ChartLineArea({ title = 'Orders this year', values = [], labels = [] }: { title?: string; values?: number[]; labels?: string[] }) {
  const [hit, setHit] = useState<number | null>(null)
  const W = 600, H = 220, P = 28
  const max = Math.max(1, ...values)
  const x = (i: number) => P + (i * (W - P * 2)) / Math.max(1, values.length - 1)
  const y = (v: number) => H - P - (v / max) * (H - P * 2)
  const line = values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ')
  const area = line + ' L' + x(values.length - 1).toFixed(1) + ' ' + (H - P) + ' L' + x(0).toFixed(1) + ' ' + (H - P) + ' Z'
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-3 flex items-baseline justify-between text-sm"><span className="font-medium text-foreground">{title}</span>{hit !== null && <span className="tabular-nums text-muted-foreground">{labels[hit]}: <span className="text-foreground">{values[hit]}</span></span>}</figcaption>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={title} className="w-full" onMouseLeave={() => setHit(null)}>
        <path d={area} className="fill-primary/10" /><path d={line} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-primary" />
        {values.map((v, i) => <g key={i}><rect x={x(i) - 14} y={0} width={28} height={H} fill="transparent" onMouseEnter={() => setHit(i)} />{hit === i && <circle cx={x(i)} cy={y(v)} r="5" className="fill-background stroke-primary" strokeWidth="2.5" />}</g>)}
        {labels.map((l, i) => i % 2 === 0 ? <text key={l} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">{l}</text> : null)}
      </svg>
    </figure>
  )
}`),
  c('ChartBarsLabelled', 'upright bars with values on top', 'Upright bars, each with its number above it and its name below.', `<ChartBarsLabelled title="Bookings by weekday" data={[{ label: 'Mon', value: 14 }, { label: 'Tue', value: 22 }, { label: 'Wed', value: 18 }, { label: 'Thu', value: 27 }, { label: 'Fri', value: 35 }, { label: 'Sat', value: 41 }]} />`, String.raw`
export function ChartBarsLabelled({ title = 'Bookings by weekday', data = [] }: { title?: string; data?: { label: string; value: number }[] }) {
  const top = Math.max(1, ...data.map(d => d.value))
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-6 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="flex h-48 items-end gap-3" role="img" aria-label={title}>
        {data.map(d => <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><span className="text-xs tabular-nums text-foreground">{d.value}</span><div className="w-full rounded-t-md bg-primary" style={{ height: (d.value / top) * 100 + '%' }} /><span className="text-xs text-muted-foreground">{d.label}</span></div>)}
      </div>
    </figure>
  )
}`),
  c('ChartBarsSideways', 'sideways bars', 'Sideways bars with the name on the left, good for long names.', `<ChartBarsSideways title="Revenue by service" data={[{ label: 'Full service', value: 482000 }, { label: 'Custom builds', value: 351000 }, { label: 'Puncture repair', value: 120000 }, { label: 'Accessories', value: 64000 }]} />`, String.raw`
export function ChartBarsSideways({ title = 'Revenue by service', data = [], prefix = 'Rs ' }: { title?: string; data?: { label: string; value: number }[]; prefix?: string }) {
  const top = Math.max(1, ...data.map(d => d.value))
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-5 text-sm font-medium text-foreground">{title}</figcaption>
      <ul className="space-y-3">{data.map(d => <li key={d.label} className="grid grid-cols-[8rem_1fr_5.5rem] items-center gap-3 text-sm"><span className="truncate text-foreground">{d.label}</span><span className="h-5 rounded bg-muted"><span className="block h-full rounded bg-primary" style={{ width: (d.value / top) * 100 + '%' }} /></span><span className="text-right tabular-nums text-muted-foreground">{prefix}{d.value.toLocaleString()}</span></li>)}</ul>
    </figure>
  )
}`),
  c('ChartDonutLegend', 'ring with legend', 'A ring split into parts with a legend beside it and the total in the middle.', `<ChartDonutLegend title="Where bookings come from" parts={${PARTS}} />`, String.raw`
export function ChartDonutLegend({ title = 'Where bookings come from', parts = [] }: { title?: string; parts?: { label: string; value: number }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1
  const tones = ['stroke-primary', 'stroke-foreground', 'stroke-muted-foreground', 'stroke-border']
  const dots = ['bg-primary', 'bg-foreground', 'bg-muted-foreground', 'bg-border']
  const r = 70, circ = 2 * Math.PI * r
  let acc = 0
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-4 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="flex flex-wrap items-center gap-8">
        <div className="relative h-44 w-44 shrink-0"><svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label={title}>{parts.map((p, i) => { const len = (p.value / total) * circ; const el = <circle key={p.label} cx="90" cy="90" r={r} fill="none" strokeWidth="22" strokeDasharray={len + ' ' + (circ - len)} strokeDashoffset={-acc} className={tones[i % tones.length]} />; acc += len; return el })}</svg><span className="absolute inset-0 flex flex-col items-center justify-center"><span className="font-display text-3xl tabular-nums text-foreground">{total}</span><span className="text-xs text-muted-foreground">in total</span></span></div>
        <ul className="space-y-2 text-sm">{parts.map((p, i) => <li key={p.label} className="flex items-center gap-3"><span className={cn('h-3 w-3 rounded-sm', dots[i % dots.length])} /><span className="text-foreground">{p.label}</span><span className="tabular-nums text-muted-foreground">{Math.round((p.value / total) * 100)}%</span></li>)}</ul>
      </div>
    </figure>
  )
}`),
  c('ChartOneStackedBar', 'one bar in parts', 'A single long bar split into coloured parts, with the parts named underneath.', `<ChartOneStackedBar title="Where the money went" parts={[{ label: 'Rent', value: 42 }, { label: 'Stock', value: 33 }, { label: 'Wages', value: 18 }, { label: 'Other', value: 7 }]} />`, String.raw`
export function ChartOneStackedBar({ title = 'Where the money went', parts = [] }: { title?: string; parts?: { label: string; value: number }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1
  const fills = ['bg-primary', 'bg-foreground', 'bg-muted-foreground', 'bg-border']
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-4 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="flex h-8 overflow-hidden rounded-lg" role="img" aria-label={title}>{parts.map((p, i) => <div key={p.label} title={p.label + ': ' + p.value} className={fills[i % fills.length]} style={{ width: (p.value / total) * 100 + '%' }} />)}</div>
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">{parts.map((p, i) => <li key={p.label} className="flex items-center gap-2"><span className={cn('h-2.5 w-2.5 rounded-sm', fills[i % fills.length])} /><span className="text-foreground">{p.label}</span><span className="tabular-nums text-muted-foreground">{p.value}%</span></li>)}</ul>
    </figure>
  )
}`),
  c('ChartMetricSparkRows', 'a figure and a tiny line each', 'Rows of metrics, each with its latest number, its change and a tiny line of the trend.', `<ChartMetricSparkRows title="This week" rows={[{ label: 'Orders', value: '184', delta: 12, series: [3, 5, 4, 7, 6, 9, 8] }, { label: 'New customers', value: '41', delta: -4, series: [6, 5, 6, 4, 5, 3, 4] }, { label: 'Refunds', value: '2', delta: 0, series: [1, 0, 1, 0, 0, 1, 0] }]} />`, String.raw`
export function ChartMetricSparkRows({ title = 'This week', rows = [] }: { title?: string; rows?: { label: string; value: string; delta: number; series: number[] }[] }) {
  const path = (s: number[]) => { const m = Math.max(1, ...s); return s.map((v, i) => (i ? 'L' : 'M') + (i * 80) / Math.max(1, s.length - 1) + ' ' + (24 - (v / m) * 22)).join(' ') }
  return (
    <figure className="rounded-2xl border border-border bg-card">
      <figcaption className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">{title}</figcaption>
      <ul className="divide-y divide-border">{rows.map(r => (
        <li key={r.label} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-4 px-5 py-4 sm:grid-cols-[1fr_6rem_6rem_5rem]">
          <span className="text-sm text-foreground">{r.label}</span><span className="font-display text-xl tabular-nums text-foreground">{r.value}</span>
          <span className={cn('hidden text-sm tabular-nums sm:block', r.delta > 0 ? 'text-primary' : r.delta < 0 ? 'text-destructive' : 'text-muted-foreground')}>{r.delta > 0 ? '+' : ''}{r.delta}%</span>
          <svg viewBox="0 0 80 26" className="h-6 w-full" aria-hidden="true"><path d={path(r.series)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-foreground" /></svg>
        </li>
      ))}</ul>
    </figure>
  )
}`),
  c('ChartDayHeatmap', 'a grid of days, darker when busier', 'A grid of squares, one for each day, darker the busier the day was.', `<ChartDayHeatmap title="Visits in the last 20 weeks" weeks={20} />`, String.raw`
export function ChartDayHeatmap({ title = 'Visits in the last 20 weeks', weeks = 20, values }: { title?: string; weeks?: number; values?: number[] }) {
  const days = weeks * 7
  const data = values ?? Array.from({ length: days }, (_, i) => Math.max(0, Math.round(Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.31)) * 5)))
  const tones = ['bg-muted', 'bg-primary/25', 'bg-primary/45', 'bg-primary/70', 'bg-primary']
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-4 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto" role="img" aria-label={title}>{data.slice(0, days).map((v, i) => <span key={i} title={String(v)} className={cn('h-3.5 w-3.5 rounded-sm', tones[Math.min(4, v)])} />)}</div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">Fewer {tones.map(t => <span key={t} className={cn('h-3 w-3 rounded-sm', t)} />)} More</p>
    </figure>
  )
}`),
  c('ChartFunnelSteps', 'funnel that narrows', 'Stages from first look to paid, each bar narrower, with the share that carried on.', `<ChartFunnelSteps title="From visit to booking" steps={[{ label: 'Visited the page', value: 4200 }, { label: 'Opened booking', value: 1380 }, { label: 'Chose a time', value: 610 }, { label: 'Paid', value: 402 }]} />`, String.raw`
export function ChartFunnelSteps({ title = 'From visit to booking', steps = [] }: { title?: string; steps?: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1)
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-5 text-sm font-medium text-foreground">{title}</figcaption>
      <ol className="space-y-2">{steps.map((s, i) => (
        <li key={s.label}>
          <div className="mx-auto flex h-11 items-center justify-between rounded-lg bg-primary px-4 text-sm text-primary-foreground" style={{ width: Math.max(28, (s.value / top) * 100) + '%', opacity: 1 - i * 0.14 }}><span className="truncate">{s.label}</span><span className="tabular-nums">{s.value.toLocaleString()}</span></div>
          {i > 0 && <p className="mt-1 text-center text-xs text-muted-foreground">{Math.round((s.value / Math.max(1, steps[i - 1].value)) * 100)}% carried on</p>}
        </li>
      ))}</ol>
    </figure>
  )
}`),
  c('ChartHalfGauge', 'half dial', 'A half-circle dial with a needle, for one figure against its scale.', `<ChartHalfGauge title="Capacity today" value={72} label="of seats booked" />`, String.raw`
export function ChartHalfGauge({ title = 'Capacity today', value = 72, label = 'of seats booked' }: { title?: string; value?: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value))
  const a = Math.PI * (1 - v / 100)
  const nx = 100 + Math.cos(a) * 70, ny = 100 - Math.sin(a) * 70
  return (
    <figure className="mx-auto w-full max-w-xs rounded-2xl border border-border bg-card p-5 text-center">
      <figcaption className="text-sm font-medium text-foreground">{title}</figcaption>
      <svg viewBox="0 0 200 116" className="mt-2 w-full" role="img" aria-label={v + '% ' + label}><path d="M20 100 A80 80 0 0 1 180 100" fill="none" strokeWidth="14" strokeLinecap="round" className="stroke-muted" /><path d="M20 100 A80 80 0 0 1 180 100" fill="none" strokeWidth="14" strokeLinecap="round" pathLength={100} strokeDasharray={v + ' 100'} className="stroke-primary transition-[stroke-dasharray] duration-700" /><line x1="100" y1="100" x2={nx} y2={ny} strokeWidth="3" strokeLinecap="round" className="stroke-foreground" /><circle cx="100" cy="100" r="6" className="fill-foreground" /></svg>
      <p className="font-display text-4xl tabular-nums text-foreground">{v}%</p><p className="text-sm text-muted-foreground">{label}</p>
    </figure>
  )
}`),
  c('ChartRadarFive', 'five-sided spread', 'Five measures drawn as a shape, so strong and weak sides are easy to see.', `<ChartRadarFive title="How we score" axes={[{ label: 'Speed', value: 8 }, { label: 'Price', value: 6 }, { label: 'Quality', value: 9 }, { label: 'Service', value: 8 }, { label: 'Range', value: 5 }]} />`, String.raw`
export function ChartRadarFive({ title = 'How we score', axes = [], max = 10 }: { title?: string; axes?: { label: string; value: number }[]; max?: number }) {
  const n = Math.max(3, axes.length), R = 78, cx = 110, cy = 100
  const pt = (i: number, f: number) => [cx + Math.sin((i * 2 * Math.PI) / n) * R * f, cy - Math.cos((i * 2 * Math.PI) / n) * R * f] as const
  const ring = (f: number) => axes.map((_, i) => pt(i, f).join(',')).join(' ')
  const shape = axes.map((a, i) => pt(i, Math.min(1, a.value / max)).join(',')).join(' ')
  return (
    <figure className="mx-auto w-full max-w-sm rounded-2xl border border-border bg-card p-5">
      <figcaption className="text-sm font-medium text-foreground">{title}</figcaption>
      <svg viewBox="0 0 220 210" className="mt-2 w-full" role="img" aria-label={title}>{[0.25, 0.5, 0.75, 1].map(f => <polygon key={f} points={ring(f)} fill="none" className="stroke-border" />)}<polygon points={shape} className="fill-primary/20 stroke-primary" strokeWidth="2" strokeLinejoin="round" />{axes.map((a, i) => { const [x, y] = pt(i, 1.18); return <text key={a.label} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-muted-foreground text-[10px]">{a.label}</text> })}</svg>
    </figure>
  )
}`),
  c('ChartLollipop', 'dots on stalks', 'Each value is a dot on a thin line, lighter than bars when there are many.', `<ChartLollipop title="Rating by branch" data={[{ label: 'Kothrud', value: 4.8 }, { label: 'Baner', value: 4.6 }, { label: 'Aundh', value: 4.4 }, { label: 'Hadapsar', value: 4.1 }, { label: 'Wakad', value: 3.9 }]} max={5} />`, String.raw`
export function ChartLollipop({ title = 'Rating by branch', data = [], max = 5 }: { title?: string; data?: { label: string; value: number }[]; max?: number }) {
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-4 text-sm font-medium text-foreground">{title}</figcaption>
      <ul className="space-y-3">{data.map(d => <li key={d.label} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-3 text-sm"><span className="text-foreground">{d.label}</span><span className="relative h-5"><span className="absolute inset-y-1/2 left-0 right-0 h-px bg-border" /><span className="absolute inset-y-1/2 left-0 h-px bg-foreground" style={{ width: (d.value / max) * 100 + '%' }} /><span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: (d.value / max) * 100 + '%' }} /></span><span className="text-right tabular-nums text-muted-foreground">{d.value}</span></li>)}</ul>
    </figure>
  )
}`),
  c('ChartWaterfall', 'ups and downs to a total', 'Starting figure, what added and what took away, ending in the total.', `<ChartWaterfall title="Monthly cash" steps={[{ label: 'Start', value: 80, total: true }, { label: 'Sales', value: 120 }, { label: 'Stock', value: -55 }, { label: 'Rent', value: -30 }, { label: 'Wages', value: -40 }, { label: 'End', value: 75, total: true }]} />`, String.raw`
export function ChartWaterfall({ title = 'Monthly cash', steps = [] }: { title?: string; steps?: { label: string; value: number; total?: boolean }[] }) {
  let run = 0
  const bars = steps.map(s => { const from = s.total ? 0 : run; const to = s.total ? s.value : run + s.value; run = to; return { ...s, lo: Math.min(from, to), hi: Math.max(from, to) } })
  const top = Math.max(1, ...bars.map(b => b.hi))
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-5 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="flex h-48 items-end gap-2" role="img" aria-label={title}>{bars.map(b => (
        <div key={b.label} className="flex h-full flex-1 flex-col justify-end">
          <div className="relative flex-1"><div className={cn('absolute inset-x-0 rounded-sm', b.total ? 'bg-foreground' : b.value >= 0 ? 'bg-primary' : 'bg-destructive')} style={{ bottom: (b.lo / top) * 100 + '%', height: Math.max(1.5, ((b.hi - b.lo) / top) * 100) + '%' }} /></div>
          <span className="mt-2 truncate text-center text-[11px] text-muted-foreground">{b.label}</span>
          <span className="text-center text-xs tabular-nums text-foreground">{b.total ? b.value : (b.value > 0 ? '+' : '') + b.value}</span>
        </div>
      ))}</div>
    </figure>
  )
}`),
  c('ChartBulletTarget', 'actual against target', 'A bar for what was done, a mark for the target and bands behind for poor, fair and good.', `<ChartBulletTarget title="Sales against target" rows={[{ label: 'This month', value: 82, target: 90 }, { label: 'This quarter', value: 61, target: 70 }, { label: 'This year', value: 48, target: 40 }]} />`, String.raw`
export function ChartBulletTarget({ title = 'Sales against target', rows = [] }: { title?: string; rows?: { label: string; value: number; target: number }[] }) {
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-5 text-sm font-medium text-foreground">{title}</figcaption>
      <ul className="space-y-6">{rows.map(r => (
        <li key={r.label}><div className="mb-2 flex justify-between text-sm"><span className="text-foreground">{r.label}</span><span className="tabular-nums text-muted-foreground">{r.value} of {r.target}</span></div>
          <div className="relative h-6 overflow-hidden rounded bg-muted"><div className="absolute inset-y-0 left-0 w-1/3 bg-foreground/10" /><div className="absolute inset-y-0 left-1/3 w-1/3 bg-foreground/5" /><div className="absolute inset-y-2 left-0 rounded-r bg-foreground" style={{ width: Math.min(100, r.value) + '%' }} /><div className="absolute inset-y-0 w-0.5 bg-primary" style={{ left: Math.min(100, r.target) + '%' }} aria-label={'target ' + r.target} /></div></li>
      ))}</ul>
    </figure>
  )
}`),
  c('ChartProportionBoxes', 'boxes sized by share', 'Boxes whose areas follow their share, so the big things are plainly big.', `<ChartProportionBoxes title="Spend by category" items={[{ label: 'Stock', value: 48 }, { label: 'Rent', value: 24 }, { label: 'Wages', value: 18 }, { label: 'Marketing', value: 6 }, { label: 'Other', value: 4 }]} />`, String.raw`
export function ChartProportionBoxes({ title = 'Spend by category', items = [] }: { title?: string; items?: { label: string; value: number }[] }) {
  const sorted = [...items].sort((a, b) => b.value - a.value)
  const total = sorted.reduce((n, i) => n + i.value, 0) || 1
  const [first, ...rest] = sorted
  const restTotal = rest.reduce((n, i) => n + i.value, 0) || 1
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-4 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="flex h-64 gap-1" role="img" aria-label={title}>
        {first && <div className="flex flex-col justify-between rounded-lg bg-primary p-4 text-primary-foreground" style={{ flexBasis: (first.value / total) * 100 + '%' }}><span className="text-sm">{first.label}</span><span className="font-display text-3xl tabular-nums">{Math.round((first.value / total) * 100)}%</span></div>}
        <div className="flex flex-1 flex-col gap-1">{rest.map((it, i) => <div key={it.label} className={cn('flex items-end justify-between rounded-lg p-3 text-xs', i === 0 ? 'bg-foreground text-background' : 'bg-muted text-foreground')} style={{ flexBasis: (it.value / restTotal) * 100 + '%', minHeight: 28 }}><span className="truncate">{it.label}</span><span className="tabular-nums">{Math.round((it.value / total) * 100)}%</span></div>)}</div>
      </div>
    </figure>
  )
}`),
  c('ChartThisVsLast', 'this period against last', 'Two lines on one grid, this year in colour and last year in grey.', `<ChartThisVsLast title="Sales, this year and last" now={[14, 18, 17, 25, 28, 33]} before={[12, 13, 16, 18, 19, 22]} labels={['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']} nowLabel="This year" beforeLabel="Last year" />`, String.raw`
export function ChartThisVsLast({ title = 'Sales, this year and last', now = [], before = [], labels = [], nowLabel = 'This year', beforeLabel = 'Last year' }: { title?: string; now?: number[]; before?: number[]; labels?: string[]; nowLabel?: string; beforeLabel?: string }) {
  const W = 600, H = 220, P = 30
  const max = Math.max(1, ...now, ...before)
  const x = (i: number, len: number) => P + (i * (W - P * 2)) / Math.max(1, len - 1)
  const y = (v: number) => H - P - (v / max) * (H - P * 2)
  const d = (s: number[]) => s.map((v, i) => (i ? 'L' : 'M') + x(i, s.length) + ' ' + y(v)).join(' ')
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium text-foreground">{title}</span><span className="flex gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-primary" />{nowLabel}</span><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-muted-foreground/60" />{beforeLabel}</span></span></figcaption>
      <svg viewBox={'0 0 ' + W + ' ' + H} className="w-full" role="img" aria-label={title}>{[0, 0.5, 1].map(f => <line key={f} x1={P} x2={W - P} y1={y(max * f)} y2={y(max * f)} className="stroke-border" strokeDasharray="3 4" />)}<path d={d(before)} fill="none" strokeWidth="2" strokeDasharray="5 4" className="stroke-muted-foreground/60" /><path d={d(now)} fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" />{labels.map((l, i) => <text key={l} x={x(i, labels.length)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">{l}</text>)}</svg>
    </figure>
  )
}`),
  c('ChartPlanBars', 'tasks as bars across days', 'Tasks drawn as bars across a week, so overlaps and gaps are easy to see.', `<ChartPlanBars title="Jobs this week" days={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} rows={[{ label: 'Kitchen', from: 0, to: 2 }, { label: 'Bathroom', from: 1, to: 3 }, { label: 'Painting', from: 3, to: 5 }, { label: 'Final clean', from: 4, to: 5 }]} />`, String.raw`
export function ChartPlanBars({ title = 'Jobs this week', days = [], rows = [] }: { title?: string; days?: string[]; rows?: { label: string; from: number; to: number }[] }) {
  const n = Math.max(1, days.length)
  return (
    <figure className="rounded-2xl border border-border bg-card p-5">
      <figcaption className="mb-4 text-sm font-medium text-foreground">{title}</figcaption>
      <div className="grid text-xs text-muted-foreground" style={{ gridTemplateColumns: '7rem repeat(' + n + ', 1fr)' }}><span />{days.map(d => <span key={d} className="border-l border-border px-2 py-1">{d}</span>)}</div>
      <ul className="mt-1">{rows.map(r => <li key={r.label} className="grid items-center border-t border-border py-2" style={{ gridTemplateColumns: '7rem 1fr' }}><span className="truncate pr-2 text-sm text-foreground">{r.label}</span><span className="relative h-6"><span className="absolute inset-y-0 rounded-md bg-primary" style={{ left: (r.from / n) * 100 + '%', width: ((r.to - r.from) / n) * 100 + '%' }} /></span></li>)}</ul>
    </figure>
  )
}`, 6),
]
