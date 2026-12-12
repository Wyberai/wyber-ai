import { piece, ALL_WEB, type Piece } from './define'

const pad = (inner: string) => `<div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-4 p-8">${inner}</div>`
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

const b = (id: string, label: string, blurb: string, usage: string, source: string): Piece =>
  piece({ id, label: 'Button: ' + label, category: 'Buttons', kinds: ALL_WEB, credits: 2, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))

export const BUTTONS: Piece[] = [
  b('BtnArrowSlide', 'sliding arrow', 'A solid button whose arrow slides forward when you point at it.', '<BtnArrowSlide label="Book a visit" />', String.raw`
export function BtnArrowSlide({ label = 'Book a visit', onClick }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 FOCUS">
      {label}
      <IcArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
    </button>
  )
}`),
  b('BtnUnderlineWipe', 'underline wipe', 'A plain text link whose underline draws itself from the left.', '<BtnUnderlineWipe label="Read the story" href="#story" />', String.raw`
export function BtnUnderlineWipe({ label = 'Read the story', href = '#' }: { label?: string; href?: string }) {
  return (
    <a href={href} className="group relative inline-block py-1 text-base font-medium text-foreground FOCUS">
      {label}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-foreground/30" />
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-foreground transition-transform duration-300 group-hover:scale-x-100" />
    </a>
  )
}`),
  b('BtnSplit', 'two part', 'The action on the left and a short promise on the right, in one outlined box.', '<BtnSplit label="Get a quote" hint="Reply in a day" />', String.raw`
export function BtnSplit({ label = 'Get a quote', hint = 'Reply in a day', onClick }: { label?: string; hint?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-14 overflow-hidden rounded-xl border border-foreground text-left text-foreground transition-colors hover:bg-foreground hover:text-background FOCUS">
      <span className="flex items-center px-6 text-base font-medium">{label}</span>
      <span className="flex items-center border-l border-current px-5 text-xs opacity-80">{hint}</span>
    </button>
  )
}`),
  b('BtnLivePill', 'live pill', 'A rounded pill with a softly pulsing dot, for something happening now.', '<BtnLivePill label="Open for bookings" />', String.raw`
export function BtnLivePill({ label = 'Open for bookings', onClick }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-11 items-center gap-3 rounded-full border border-border bg-card pl-4 pr-5 text-sm text-foreground transition-colors hover:bg-muted FOCUS">
      <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
      </span>
      {label}
    </button>
  )
}`),
  b('BtnFillUp', 'fill up', 'An outlined button that fills with solid colour from the bottom edge.', '<BtnFillUp label="See our work" />', String.raw`
export function BtnFillUp({ label = 'See our work', onClick }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group relative inline-flex h-12 items-center overflow-hidden rounded-lg border border-foreground px-7 text-sm font-medium text-foreground transition-colors duration-300 hover:text-background FOCUS">
      <span aria-hidden="true" className="absolute inset-0 translate-y-full bg-foreground transition-transform duration-300 group-hover:translate-y-0" />
      <span className="relative">{label}</span>
    </button>
  )
}`),
  b('BtnRoundIcon', 'round icon', 'A round button with just an icon, named for screen readers.', '<BtnRoundIcon label="Call us" />', String.raw`
export function BtnRoundIcon({ label = 'Call us', onClick }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-primary hover:text-primary-foreground FOCUS">
      <IcPhone className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}`),
  b('BtnTicket', 'ticket', 'The action and its price in one button, split by a dashed tear line.', '<BtnTicket label="Book the tasting" price="Rs 499" />', String.raw`
export function BtnTicket({ label = 'Book the tasting', price = 'Rs 499', onClick }: { label?: string; price?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-14 items-stretch rounded-xl border border-foreground bg-background text-foreground transition-colors hover:bg-muted FOCUS">
      <span className="flex items-center px-6 text-base font-medium">{label}</span>
      <span aria-hidden="true" className="my-2 border-l border-dashed border-foreground/50" />
      <span className="flex items-center px-5 font-display text-lg">{price}</span>
    </button>
  )
}`),
  b('BtnCopyCode', 'copy code', 'Shows a code and copies it on one press, then says so.', '<BtnCopyCode text="SPRING20" />', String.raw`
export function BtnCopyCode({ text = 'SPRING20', label = 'Copy' }: { text?: string; label?: string }) {
  const [done, setDone] = useState(false)
  const copy = () => {
    try { navigator.clipboard?.writeText(text) } catch { /* the page may not allow it */ }
    setDone(true)
    setTimeout(() => setDone(false), 1800)
  }
  return (
    <button type="button" onClick={copy} className="inline-flex h-11 items-center gap-4 rounded-lg border border-dashed border-foreground/50 px-4 font-mono text-sm text-foreground transition-colors hover:bg-muted FOCUS">
      <span>{text}</span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
        {done ? <IcCheck className="h-4 w-4 text-primary" aria-hidden="true" /> : <IcCopy className="h-4 w-4" aria-hidden="true" />}
        {done ? 'Copied' : label}
      </span>
    </button>
  )
}`),
  b('BtnDownloadCard', 'download card', 'A file to download, with its type and size under the name.', '<BtnDownloadCard label="Price list" meta="PDF, 1.2 MB" href="#" />', String.raw`
export function BtnDownloadCard({ label = 'Price list', meta = 'PDF, 1.2 MB', href = '#' }: { label?: string; meta?: string; href?: string }) {
  return (
    <a href={href} download className="group inline-flex items-center gap-4 rounded-xl border border-border bg-card px-5 py-3 text-left transition-colors hover:border-foreground FOCUS">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-foreground"><IcDownload className="h-5 w-5" aria-hidden="true" /></span>
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">{meta}</span>
      </span>
    </a>
  )
}`),
  b('BtnSegmented', 'segmented choice', 'Two to four options in one bar, with the chosen one lifted.', '<BtnSegmented options={[\'Day\', \'Week\', \'Month\']} />', String.raw`
export function BtnSegmented({ options = ['Day', 'Week', 'Month'], value, onChange }: { options?: string[]; value?: string; onChange?: (v: string) => void }) {
  const [on, setOn] = useState(value ?? options[0])
  return (
    <div role="group" className="inline-flex rounded-lg border border-border bg-muted p-1">
      {options.map(o => (
        <button key={o} type="button" aria-pressed={o === on} onClick={() => { setOn(o); onChange?.(o) }} className={cn('h-9 rounded-md px-4 text-sm transition-colors FOCUS', o === on ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{o}</button>
      ))}
    </div>
  )
}`),
  b('BtnStepper', 'quantity stepper', 'Minus, a number and plus, kept between a lowest and a highest value.', '<BtnStepper value={2} max={10} />', String.raw`
export function BtnStepper({ value = 1, min = 0, max = 99, onChange }: { value?: number; min?: number; max?: number; onChange?: (n: number) => void }) {
  const [n, setN] = useState(value)
  const set = (v: number) => { const x = Math.max(min, Math.min(max, v)); setN(x); onChange?.(x) }
  return (
    <div className="inline-flex h-11 items-center rounded-lg border border-border">
      <button type="button" aria-label="Fewer" onClick={() => set(n - 1)} disabled={n <= min} className="flex h-full w-11 items-center justify-center text-foreground transition-colors hover:bg-muted disabled:opacity-40 FOCUS"><IcMinus className="h-4 w-4" aria-hidden="true" /></button>
      <span aria-live="polite" className="w-10 text-center text-sm tabular-nums text-foreground">{n}</span>
      <button type="button" aria-label="More" onClick={() => set(n + 1)} disabled={n >= max} className="flex h-full w-11 items-center justify-center text-foreground transition-colors hover:bg-muted disabled:opacity-40 FOCUS"><IcPlus className="h-4 w-4" aria-hidden="true" /></button>
    </div>
  )
}`),
  b('BtnAsync', 'working then done', 'Shows a spinner while it works, then a tick, then goes back.', '<BtnAsync label="Send request" doneLabel="Sent" />', String.raw`
export function BtnAsync({ label = 'Send request', doneLabel = 'Sent', onClick }: { label?: string; doneLabel?: string; onClick?: () => void | Promise<unknown> }) {
  const [s, setS] = useState<'idle' | 'busy' | 'done'>('idle')
  const go = async () => {
    if (s !== 'idle') return
    setS('busy')
    try { await onClick?.() } catch { /* the caller shows its own error */ }
    await new Promise(r => setTimeout(r, 900))
    setS('done')
    setTimeout(() => setS('idle'), 2000)
  }
  return (
    <button type="button" onClick={go} disabled={s === 'busy'} className="inline-flex h-12 min-w-[10rem] items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground disabled:opacity-80 FOCUS">
      {s === 'busy' ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />Working</> : s === 'done' ? <><IcCheck className="h-4 w-4" aria-hidden="true" />{doneLabel}</> : label}
    </button>
  )
}`),
  b('BtnHardShadow', 'hard shadow', 'A blunt offset shadow that the button presses into.', '<BtnHardShadow label="Order now" />', String.raw`
export function BtnHardShadow({ label = 'Order now', onClick }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-12 items-center rounded-md border-2 border-foreground bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-[4px_4px_0_0_hsl(var(--foreground))] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none FOCUS">{label}</button>
  )
}`),
  b('BtnFabLabel', 'round action that opens', 'A round button with an icon that widens to show its words on hover or focus.', '<BtnFabLabel label="Ask us" />', String.raw`
export function BtnFabLabel({ label = 'Ask us', onClick }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="group flex h-14 items-center overflow-hidden rounded-full bg-primary px-4 text-primary-foreground shadow-md FOCUS">
      <IcMessageSquare className="h-6 w-6 shrink-0" aria-hidden="true" />
      <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 text-sm font-medium transition-[max-width,padding] duration-300 group-hover:max-w-[8rem] group-hover:pl-3 group-focus-visible:max-w-[8rem] group-focus-visible:pl-3">{label}</span>
    </button>
  )
}`),
]
