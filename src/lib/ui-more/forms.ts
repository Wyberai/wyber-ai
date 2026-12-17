import { piece, PRODUCT, type Piece } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const pad = (inner: string) => `<div className="mx-auto max-w-md p-6">${inner}</div>`
const f = (id: string, label: string, blurb: string, usage: string, source: string, credits = 4): Piece =>
  piece({ id, label: 'Form: ' + label, category: 'App forms and inputs', kinds: PRODUCT, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))
const INPUT = 'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS'

export const FORMS: Piece[] = [
  f('FormInlineEdit', 'click the text to edit it', 'Plain text that turns into a box when pressed; Enter saves it and Escape puts it back.', '<FormInlineEdit value="Saturday family pack" />', String.raw`
export function FormInlineEdit({ value = 'Saturday family pack', onSave }: { value?: string; onSave?: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [draft, setDraft] = useState(value)
  const [edit, setEdit] = useState(false)
  const save = () => { setText(draft); setEdit(false); onSave?.(draft) }
  if (!edit) return <button type="button" onClick={() => { setDraft(text); setEdit(true) }} className="group inline-flex items-center gap-2 rounded-md px-2 py-1 text-left text-lg text-foreground transition-colors hover:bg-muted FOCUS">{text}<IcPencil className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" /></button>
  return <input autoFocus value={draft} onChange={e => setDraft(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEdit(false) }} aria-label="Edit text" className="h-10 w-full max-w-sm rounded-md border border-foreground bg-background px-2 text-lg text-foreground focus:outline-none" />
}`),
  f('FormPhoneNumber', 'phone with a country code', 'A country code list and a number box that groups the digits as you type.', '<FormPhoneNumber />', String.raw`
export function FormPhoneNumber({ label = 'Mobile number', codes = ['+91', '+1', '+44', '+971', '+65'], onChange }: { label?: string; codes?: string[]; onChange?: (full: string) => void }) {
  const [code, setCode] = useState(codes[0])
  const [num, setNum] = useState('')
  const show = num.length > 5 ? num.slice(0, 5) + ' ' + num.slice(5) : num
  const set = (raw: string) => { const d = raw.replace(/\D/g, '').slice(0, 10); setNum(d); onChange?.(code + d) }
  return (
    <label className="block text-sm text-foreground">{label}
      <span className="mt-2 flex gap-2"><select aria-label="Country code" value={code} onChange={e => setCode(e.target.value)} className="h-11 rounded-lg border border-border bg-background px-2 text-sm text-foreground FOCUS">{codes.map(c => <option key={c}>{c}</option>)}</select><input inputMode="tel" autoComplete="tel-national" value={show} onChange={e => set(e.target.value)} placeholder="98765 43210" className="${INPUT}" /></span>
      <span className="mt-1.5 block text-xs text-muted-foreground">{num.length === 10 ? 'Looks complete' : num.length ? 10 - num.length + ' more digits' : 'We only use this to confirm your booking'}</span>
    </label>
  )
}`),
  f('FormMoneyBox', 'amount with a currency sign', 'A box with Rs in front that puts commas in as you type and passes the plain number on.', '<FormMoneyBox label="Advance paid" />', String.raw`
export function FormMoneyBox({ label = 'Advance paid', prefix = 'Rs', onChange }: { label?: string; prefix?: string; onChange?: (n: number) => void }) {
  const [raw, setRaw] = useState('')
  const set = (v: string) => { const d = v.replace(/[^\d]/g, '').slice(0, 9); setRaw(d); onChange?.(Number(d || 0)) }
  return (
    <label className="block text-sm text-foreground">{label}
      <span className="mt-2 flex h-11 items-center rounded-lg border border-border bg-background focus-within:border-foreground"><span className="px-3 text-muted-foreground">{prefix}</span><input inputMode="numeric" value={raw ? Number(raw).toLocaleString() : ''} onChange={e => set(e.target.value)} placeholder="0" className="h-full w-full bg-transparent pr-3 text-right tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none" /></span>
    </label>
  )
}`),
  f('FormTagBox', 'type and press Enter to add', 'Type a word and press Enter to make it a tag; Backspace takes the last one off.', '<FormTagBox label="Skills" initial={["Welding", "Fitting"]} />', String.raw`
export function FormTagBox({ label = 'Skills', initial = [], onChange }: { label?: string; initial?: string[]; onChange?: (t: string[]) => void }) {
  const [tags, setTags] = useState(initial)
  const [text, setText] = useState('')
  const put = (t: string[]) => { setTags(t); onChange?.(t) }
  return (
    <div className="text-sm text-foreground"><label htmlFor="ftb">{label}</label>
      <div className="mt-2 flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-background p-1.5 focus-within:border-foreground">{tags.map(t => <span key={t} className="inline-flex items-center gap-1 rounded-md bg-muted py-1 pl-2 pr-1 text-xs">{t}<button type="button" aria-label={'Remove ' + t} onClick={() => put(tags.filter(x => x !== t))} className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-background FOCUS"><IcX className="h-3 w-3" aria-hidden="true" /></button></span>)}
        <input id="ftb" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && text.trim()) { e.preventDefault(); if (!tags.includes(text.trim())) put([...tags, text.trim()]); setText('') } else if (e.key === 'Backspace' && !text && tags.length) put(tags.slice(0, -1)) }} placeholder={tags.length ? '' : 'Type and press Enter'} className="h-8 min-w-[6rem] flex-1 bg-transparent px-1 text-foreground placeholder:text-muted-foreground focus:outline-none" /></div>
    </div>
  )
}`),
  f('FormDateRangeQuick', 'from and to with quick picks', 'Two date boxes and buttons for today, the last 7 days and the last 30.', '<FormDateRangeQuick />', String.raw`
export function FormDateRangeQuick({ onChange }: { onChange?: (from: string, to: string) => void }) {
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const today = new Date()
  const [from, setFrom] = useState(iso(new Date(today.getTime() - 6 * 864e5)))
  const [to, setTo] = useState(iso(today))
  const quick = (days: number) => { const f2 = iso(new Date(today.getTime() - (days - 1) * 864e5)); setFrom(f2); setTo(iso(today)); onChange?.(f2, iso(today)) }
  return (
    <div className="space-y-3 text-sm text-foreground">
      <div className="flex gap-2">{[['Today', 1], ['7 days', 7], ['30 days', 30]].map(([l, d]) => <button key={l as string} type="button" onClick={() => quick(d as number)} className="h-8 rounded-full border border-border px-3 text-xs transition-colors hover:bg-muted FOCUS">{l}</button>)}</div>
      <div className="grid grid-cols-2 gap-3"><label>From<input type="date" value={from} max={to} onChange={e => { setFrom(e.target.value); onChange?.(e.target.value, to) }} className="${INPUT} mt-1.5" /></label><label>To<input type="date" value={to} min={from} onChange={e => { setTo(e.target.value); onChange?.(from, e.target.value) }} className="${INPUT} mt-1.5" /></label></div>
    </div>
  )
}`),
  f('FormTimeSlots', 'pick a time from a grid', 'A grid of time buttons, some taken and greyed out, one chosen.', '<FormTimeSlots slots={["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30"]} taken={["09:30", "11:00"]} />', String.raw`
export function FormTimeSlots({ slots = [], taken = [], onPick }: { slots?: string[]; taken?: string[]; onPick?: (s: string) => void }) {
  const [on, setOn] = useState('')
  return (
    <div role="radiogroup" aria-label="Pick a time" className="grid grid-cols-4 gap-2">{slots.map(s => { const gone = taken.includes(s); return <button key={s} type="button" role="radio" aria-checked={on === s} disabled={gone} onClick={() => { setOn(s); onPick?.(s) }} className={cn('h-10 rounded-lg border text-sm tabular-nums transition-colors FOCUS', gone ? 'cursor-not-allowed border-border text-muted-foreground line-through opacity-60' : on === s ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted')}>{s}</button> })}</div>
  )
}`),
  f('FormFaceRating', 'five faces to rate with', 'Five faces from unhappy to delighted, one press to say how it went.', '<FormFaceRating question="How was your visit?" />', String.raw`
export function FormFaceRating({ question = 'How was your visit?', onPick }: { question?: string; onPick?: (n: number) => void }) {
  const [on, setOn] = useState(0)
  const faces = ['Very bad', 'Bad', 'Fine', 'Good', 'Great']
  return (
    <fieldset className="text-center"><legend className="mb-4 text-base font-medium text-foreground">{question}</legend>
      <div className="flex justify-center gap-2">{faces.map((l, i) => <button key={l} type="button" aria-pressed={on === i + 1} onClick={() => { setOn(i + 1); onPick?.(i + 1) }} className={cn('flex h-14 w-14 flex-col items-center justify-center rounded-xl border text-2xl transition-colors FOCUS', on === i + 1 ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted')} title={l}><span aria-hidden="true">{['😞', '🙁', '😐', '🙂', '😍'][i]}</span><span className="sr-only">{l}</span></button>)}</div>
      <p className="mt-3 h-5 text-sm text-muted-foreground" aria-live="polite">{on ? faces[on - 1] : ''}</p>
    </fieldset>
  )
}`),
  f('FormSwitchList', 'switches with a line of explanation', 'Settings as a list of switches, each saying what it does in a sentence.', '<FormSwitchList items={[{ label: "Booking reminders", hint: "A text the day before", on: true }, { label: "Weekly summary", hint: "Every Monday by email", on: true }, { label: "Marketing offers", hint: "Occasional, never daily", on: false }]} />', String.raw`
export function FormSwitchList({ items = [], onChange }: { items?: { label: string; hint?: string; on?: boolean }[]; onChange?: (label: string, on: boolean) => void }) {
  const [state, setState] = useState<Record<string, boolean>>(Object.fromEntries(items.map(i => [i.label, !!i.on])))
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">{items.map(i => <li key={i.label} className="flex items-center gap-4 px-5 py-4"><div className="flex-1"><p className="text-sm font-medium text-foreground">{i.label}</p>{i.hint && <p className="text-sm text-muted-foreground">{i.hint}</p>}</div><button type="button" role="switch" aria-checked={state[i.label]} aria-label={i.label} onClick={() => { const v = !state[i.label]; setState(s => ({ ...s, [i.label]: v })); onChange?.(i.label, v) }} className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors FOCUS', state[i.label] ? 'bg-primary' : 'bg-muted')}><span className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-background shadow transition-transform', state[i.label] && 'translate-x-5')} /></button></li>)}</ul>
  )
}`),
  f('FormAddressBlock', 'address with PIN check', 'Street, city and a six-digit PIN that says at once if it cannot be right.', '<FormAddressBlock />', String.raw`
export function FormAddressBlock({ onChange }: { onChange?: (a: Record<string, string>) => void }) {
  const [a, setA] = useState({ street: '', city: '', pin: '' })
  const bad = a.pin.length > 0 && !/^[1-9][0-9]{5}$/.test(a.pin)
  const set = (k: string, v: string) => { const n = { ...a, [k]: k === 'pin' ? v.replace(/\D/g, '').slice(0, 6) : v }; setA(n); onChange?.(n) }
  return (
    <div className="space-y-3 text-sm text-foreground">
      <label className="block">Street and area<input value={a.street} onChange={e => set('street', e.target.value)} autoComplete="street-address" className="${INPUT} mt-1.5" /></label>
      <div className="grid grid-cols-[1fr_8rem] gap-3"><label>City<input value={a.city} onChange={e => set('city', e.target.value)} autoComplete="address-level2" className="${INPUT} mt-1.5" /></label><label>PIN code<input inputMode="numeric" value={a.pin} onChange={e => set('pin', e.target.value)} aria-invalid={bad} aria-describedby="fab-pin" autoComplete="postal-code" className={cn('${INPUT} mt-1.5', bad && 'border-destructive')} /></label></div>
      <p id="fab-pin" role={bad ? 'alert' : undefined} className={cn('text-xs', bad ? 'text-destructive' : 'text-muted-foreground')}>{bad ? 'A PIN code has six digits and does not start with 0.' : 'We use this only to plan the delivery.'}</p>
    </div>
  )
}`),
  f('FormAutosaveNote', 'a box that saves as you type', 'A notes box that says Saving, then Saved, so nobody wonders if their words are kept.', '<FormAutosaveNote label="Notes for the team" />', String.raw`
export function FormAutosaveNote({ label = 'Notes for the team', onSave }: { label?: string; onSave?: (v: string) => void }) {
  const [v, setV] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  const change = (x: string) => { setV(x); setState('saving'); if (t.current) clearTimeout(t.current); t.current = setTimeout(() => { onSave?.(x); setState('saved') }, 900) }
  useEffect(() => () => { if (t.current) clearTimeout(t.current) }, [])
  return (
    <label className="block text-sm text-foreground"><span className="flex items-baseline justify-between">{label}<span aria-live="polite" className="text-xs text-muted-foreground">{state === 'saving' ? 'Saving...' : state === 'saved' ? 'Saved' : ''}</span></span><textarea value={v} onChange={e => change(e.target.value)} rows={4} className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" placeholder="Anything the next person should know" /></label>
  )
}`),
  f('FormCountedText', 'a box with a letter count', 'A text box that counts down the letters left and turns the count red at the limit.', '<FormCountedText label="Describe the problem" max={200} />', String.raw`
export function FormCountedText({ label = 'Describe the problem', max = 200 }: { label?: string; max?: number }) {
  const [v, setV] = useState('')
  const left = max - v.length
  return (
    <label className="block text-sm text-foreground">{label}<textarea value={v} maxLength={max} onChange={e => setV(e.target.value)} rows={4} className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground FOCUS" /><span className={cn('mt-1.5 block text-right text-xs tabular-nums', left <= 20 ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">{left} left</span></label>
  )
}`, 3),
  f('FormOptionCards', 'choose one of a few big cards', 'Three or four large cards to pick one from, each with a title and a line, like delivery options.', '<FormOptionCards title="How should we deliver?" options={[{ title: "Pick up", text: "Ready in 2 hours. Free.", price: "Rs 0" }, { title: "Same day", text: "Delivered by 8 pm.", price: "Rs 80" }, { title: "Next day", text: "Between 10 am and 2 pm.", price: "Rs 40" }]} />', String.raw`
export function FormOptionCards({ title = 'How should we deliver?', options = [], onPick }: { title?: string; options?: { title: string; text?: string; price?: string }[]; onPick?: (t: string) => void }) {
  const [on, setOn] = useState(options[0]?.title ?? '')
  return (
    <fieldset><legend className="mb-3 text-sm font-medium text-foreground">{title}</legend><div role="radiogroup" className="space-y-2">{options.map(o => <button key={o.title} type="button" role="radio" aria-checked={on === o.title} onClick={() => { setOn(o.title); onPick?.(o.title) }} className={cn('flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-colors FOCUS', on === o.title ? 'border-foreground bg-card' : 'border-border hover:border-foreground/50')}><span aria-hidden="true" className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', on === o.title ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{on === o.title && <IcCheck className="h-3 w-3" />}</span><span className="flex-1"><span className="block text-sm font-medium text-foreground">{o.title}</span><span className="block text-sm text-muted-foreground">{o.text}</span></span><span className="text-sm tabular-nums text-foreground">{o.price}</span></button>)}</div></fieldset>
  )
}`),
  f('FormCouponApply', 'enter a code and apply it', 'A code box and an Apply button that says what the code did, or why it did not work.', '<FormCouponApply valid={{ SPRING20: "20% off applied" }} />', String.raw`
export function FormCouponApply({ valid = {} }: { valid?: Record<string, string> }) {
  const [code, setCode] = useState('')
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null)
  const apply = () => { const k = code.trim().toUpperCase(); setRes(valid[k] ? { ok: true, text: valid[k] } : { ok: false, text: 'That code is not valid or has ended.' }) }
  return (
    <div className="text-sm text-foreground"><div className="flex gap-2"><input value={code} onChange={e => { setCode(e.target.value); setRes(null) }} onKeyDown={e => { if (e.key === 'Enter') apply() }} placeholder="Discount code" aria-label="Discount code" className="${INPUT} uppercase" /><button type="button" onClick={apply} className="h-11 shrink-0 rounded-lg bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90 FOCUS">Apply</button></div>
      <p role="status" className={cn('mt-2 flex items-center gap-1.5 text-xs', res?.ok ? 'text-primary' : 'text-destructive')}>{res && (res.ok ? <IcCheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <IcXCircle className="h-3.5 w-3.5" aria-hidden="true" />)}{res?.text}</p></div>
  )
}`, 3),
  f('FormTwoHandleRange', 'a range with a low and a high', 'Two sliders on one scale to set a lowest and a highest, with both numbers shown.', '<FormTwoHandleRange label="Price range" min={0} max={5000} step={100} />', String.raw`
export function FormTwoHandleRange({ label = 'Price range', min = 0, max = 5000, step = 100, prefix = 'Rs ', onChange }: { label?: string; min?: number; max?: number; step?: number; prefix?: string; onChange?: (lo: number, hi: number) => void }) {
  const [lo, setLo] = useState(Math.round((max - min) * 0.2 / step) * step + min)
  const [hi, setHi] = useState(Math.round((max - min) * 0.7 / step) * step + min)
  const span = max - min || 1
  return (
    <div className="text-sm text-foreground"><div className="mb-3 flex justify-between"><span>{label}</span><span className="tabular-nums text-muted-foreground">{prefix}{lo.toLocaleString()} to {prefix}{hi.toLocaleString()}</span></div>
      <div className="relative h-6"><div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" /><div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary" style={{ left: ((lo - min) / span) * 100 + '%', right: (1 - (hi - min) / span) * 100 + '%' }} />
        <input type="range" aria-label={label + ' lowest'} min={min} max={max} step={step} value={lo} onChange={e => { const v = Math.min(Number(e.target.value), hi - step); setLo(v); onChange?.(v, hi) }} className="pointer-events-none absolute inset-0 w-full appearance-none bg-transparent accent-primary [&::-webkit-slider-thumb]:pointer-events-auto" />
        <input type="range" aria-label={label + ' highest'} min={min} max={max} step={step} value={hi} onChange={e => { const v = Math.max(Number(e.target.value), lo + step); setHi(v); onChange?.(lo, v) }} className="pointer-events-none absolute inset-0 w-full appearance-none bg-transparent accent-primary [&::-webkit-slider-thumb]:pointer-events-auto" /></div>
    </div>
  )
}`, 5),
  f('FormLiveEmailCheck', 'email that checks as you type', 'An email box that tells you, line by line, what is still wrong before you press send.', '<FormLiveEmailCheck />', String.raw`
export function FormLiveEmailCheck({ label = 'Email address', onValid }: { label?: string; onValid?: (v: string) => void }) {
  const [v, setV] = useState('')
  const [touched, setTouched] = useState(false)
  const checks = [{ ok: v.includes('@'), text: 'Has an @' }, { ok: /@[^@\s]+\.[^@\s]{2,}$/.test(v), text: 'Has a domain like gmail.com' }, { ok: !/\s/.test(v) && v.length > 0, text: 'No spaces' }]
  const good = checks.every(c => c.ok)
  useEffect(() => { if (good) onValid?.(v) }, [good, v])
  return (
    <div className="text-sm text-foreground"><label>{label}<input type="email" value={v} onChange={e => setV(e.target.value)} onBlur={() => setTouched(true)} autoComplete="email" aria-invalid={touched && !good} className={cn('${INPUT} mt-1.5', touched && !good && 'border-destructive')} /></label>
      <ul className="mt-2 space-y-1">{checks.map(c => <li key={c.text} className={cn('flex items-center gap-2 text-xs', c.ok ? 'text-primary' : 'text-muted-foreground')}>{c.ok ? <IcCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <IcCircleDot className="h-3.5 w-3.5" aria-hidden="true" />}{c.text}</li>)}</ul></div>
  )
}`, 4),
  f('FormSearchSelect', 'type to find, then choose', 'A box that narrows a long list as you type, with arrow keys and Enter to choose.', '<FormSearchSelect label="Customer" options={["Anita Deshmukh", "Rahul Mehta", "Farah Khan", "Vikram Rao", "Meera Iyer", "Kabir Shah"]} />', String.raw`
export function FormSearchSelect({ label = 'Customer', options = [], onPick }: { label?: string; options?: string[]; onPick?: (v: string) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const list = options.filter(o => o.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6)
  const pick = (o: string) => { setQ(o); setOpen(false); onPick?.(o) }
  return (
    <div className="relative text-sm text-foreground"><label>{label}<input role="combobox" aria-expanded={open} aria-controls="fss-list" value={q} onChange={e => { setQ(e.target.value); setOpen(true); setHi(0) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(list.length - 1, hi + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(0, hi - 1)) } else if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi]) } else if (e.key === 'Escape') setOpen(false) }} className="${INPUT} mt-1.5" /></label>
      {open && <ul id="fss-list" role="listbox" className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-md">{list.length ? list.map((o, i) => <li key={o} role="option" aria-selected={i === hi}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(o)} className={cn('block w-full px-3 py-2 text-left', i === hi ? 'bg-muted text-foreground' : 'text-foreground')}>{o}</button></li>) : <li className="px-3 py-2 text-muted-foreground">No match</li>}</ul>}</div>
  )
}`, 5),
]

