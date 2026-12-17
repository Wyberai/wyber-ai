'use client'
import { useEffect, useRef, useState } from 'react'

/**
 * The hero's product, running. A prompt is typed, a build streams in (files, a failed step that repairs itself, a security
 * scan), the app assembles in stages, and when it is done it is a working little app: click it. It starts by itself and
 * cycles through three examples; as soon as the visitor types an idea in the prompt above it, it builds that one
 * (matched to the closest example, titled with their own words). It is an illustration of a typical small build, and
 * says so. Reduced motion: it shows the finished app at once and never loops.
 */

type Kind = 'dues' | 'book' | 'stock'
type Line = { t: number; kind: 'ok' | 'err' | 'fix' | 'live'; text: string; stage?: number; cost?: number }
type Scenario = { id: Kind; title: string; prompt: string; host: string; credits: number; lines: Line[] }

const SCENARIOS: Scenario[] = [
  {
    id: 'dues', title: 'Dues', prompt: 'A tracker for invoices my clients have not paid', host: 'dues', credits: 14,
    lines: [
      { t: 0, kind: 'ok', text: 'Reading your description', cost: 1 },
      { t: 700, kind: 'ok', text: 'Planning 3 screens and 1 table', cost: 2 },
      { t: 1500, kind: 'ok', text: 'Creating table invoices', stage: 1, cost: 4 },
      { t: 2400, kind: 'ok', text: 'Writing InvoiceList.tsx', stage: 2, cost: 7 },
      { t: 3300, kind: 'err', text: 'Error: missing import in InvoiceList.tsx' },
      { t: 4000, kind: 'fix', text: 'Repaired the file, building again', cost: 9 },
      { t: 4900, kind: 'ok', text: 'Adding sign-in and roles', stage: 3, cost: 11 },
      { t: 5800, kind: 'ok', text: 'Security scan: 0 findings', cost: 13 },
      { t: 6600, kind: 'live', text: 'Live preview ready', stage: 4, cost: 14 },
    ],
  },
  {
    id: 'book', title: 'Chairside', prompt: 'A booking page for my salon', host: 'chairside', credits: 16,
    lines: [
      { t: 0, kind: 'ok', text: 'Reading your description', cost: 1 },
      { t: 700, kind: 'ok', text: 'Planning a week view and 2 tables', cost: 3 },
      { t: 1500, kind: 'ok', text: 'Creating tables services and slots', stage: 1, cost: 5 },
      { t: 2400, kind: 'ok', text: 'Writing WeekGrid.tsx', stage: 2, cost: 8 },
      { t: 3400, kind: 'err', text: 'Error: slots.starts_at is not a column' },
      { t: 4100, kind: 'fix', text: 'Repaired the query, building again', cost: 11 },
      { t: 5000, kind: 'ok', text: 'Adding confirmation emails', stage: 3, cost: 13 },
      { t: 5900, kind: 'ok', text: 'Security scan: 0 findings', cost: 15 },
      { t: 6700, kind: 'live', text: 'Live preview ready', stage: 4, cost: 16 },
    ],
  },
  {
    id: 'stock', title: 'Stockroom', prompt: 'Inventory for a small shop', host: 'stockroom', credits: 12,
    lines: [
      { t: 0, kind: 'ok', text: 'Reading your description', cost: 1 },
      { t: 700, kind: 'ok', text: 'Planning a stock list and alerts', cost: 2 },
      { t: 1500, kind: 'ok', text: 'Creating table items', stage: 1, cost: 4 },
      { t: 2400, kind: 'ok', text: 'Writing StockTable.tsx', stage: 2, cost: 6 },
      { t: 3300, kind: 'err', text: 'Error: type mismatch in reorderLevel' },
      { t: 4000, kind: 'fix', text: 'Repaired the type, building again', cost: 8 },
      { t: 4900, kind: 'ok', text: 'Adding low-stock alerts', stage: 3, cost: 10 },
      { t: 5800, kind: 'ok', text: 'Security scan: 0 findings', cost: 11 },
      { t: 6600, kind: 'live', text: 'Live preview ready', stage: 4, cost: 12 },
    ],
  },
]

export function matchScenario(idea: string): Kind {
  const s = idea.toLowerCase()
  if (/book|salon|appoint|calendar|schedul|slot|clinic|class|reserv/.test(s)) return 'book'
  if (/stock|invent|warehouse|shop|store|supply|item|product/.test(s)) return 'stock'
  return 'dues'
}

/** Time into the build as m:ss. A build streams in real time, so this is the clock of the build. */
const tc = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`

const IconOk = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
const IconErr = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
const IconFix = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 11-1.5-3.5M13 3v3h-3" /></svg>

export function BuildTheatre({ idea, auto }: { idea: string; auto: boolean }) {
  const [sIdx, setSIdx] = useState(0)
  const [typed, setTyped] = useState(0)
  const [shown, setShown] = useState(0)
  const [stage, setStage] = useState(0)
  const [cost, setCost] = useState(0)
  const [phase, setPhase] = useState<'typing' | 'building' | 'done'>('typing')
  const scenario = SCENARIOS[sIdx]
  // the state chip shows what the build is really doing right now, from the same events the log shows
  const lastKind = shown > 0 ? scenario.lines[shown - 1].kind : null
  const state: { text: string; tone: 'idle' | 'work' | 'fix' | 'live' } = phase === 'typing' ? { text: 'Reading your idea', tone: 'idle' } : phase === 'done' ? { text: 'Live', tone: 'live' } : lastKind === 'err' ? { text: 'Fixing an error', tone: 'fix' } : { text: `Building ${Math.min(shown, scenario.lines.length)}/${scenario.lines.length}`, tone: 'work' }
  const prompt = idea.trim().length >= 8 ? idea.trim().slice(0, 90) : scenario.prompt
  const timers = useRef<number[]>([])
  const logRef = useRef<HTMLOListElement>(null)
  const reduce = useRef(false)

  // a typed idea picks the matching example
  useEffect(() => {
    if (idea.trim().length >= 8) setSIdx(SCENARIOS.findIndex(s => s.id === matchScenario(idea)))
  }, [idea])

  useEffect(() => {
    reduce.current = matchMedia('(prefers-reduced-motion: reduce)').matches
    const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
    const at = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)) }
    clear()
    const sc = SCENARIOS[sIdx]
    if (reduce.current) { setTyped(99); setShown(sc.lines.length); setStage(4); setCost(sc.credits); setPhase('done'); return clear }
    setTyped(0); setShown(0); setStage(0); setCost(0); setPhase('typing')
    const text = (idea.trim().length >= 8 ? idea.trim().slice(0, 90) : sc.prompt)
    const typeMs = Math.min(1500, text.length * 26)
    for (let i = 1; i <= text.length; i++) at((typeMs * i) / text.length, () => setTyped(i))
    const base = typeMs + 500
    at(base - 100, () => setPhase('building'))
    sc.lines.forEach((l, i) => at(base + l.t, () => {
      setShown(i + 1)
      if (l.stage !== undefined) setStage(l.stage)
      if (l.cost !== undefined) setCost(l.cost)
    }))
    at(base + sc.lines[sc.lines.length - 1].t + 400, () => setPhase('done'))
    if (auto && !(idea.trim().length >= 8)) at(base + sc.lines[sc.lines.length - 1].t + 7500, () => setSIdx(i => (i + 1) % SCENARIOS.length))
    return clear
  }, [sIdx, idea, auto])

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }) }, [shown])

  // pointer tilt
  const root = useRef<HTMLDivElement>(null)
  const tilt = (e: React.PointerEvent) => {
    const el = root.current; if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - .5) * 5}deg`)
    el.style.setProperty('--rx', `${-(((e.clientY - r.top) / r.height) - .5) * 4}deg`)
  }
  const flat = () => { root.current?.style.setProperty('--ry', '0deg'); root.current?.style.setProperty('--rx', '0deg') }

  return (
    <div className="rt" ref={root} onPointerMove={tilt} onPointerLeave={flat} data-phase={phase}>
      <div className="rt-win">
        <div className="rt-top">
          <span className={`rt-state rt-${state.tone}`} role="status"><i aria-hidden="true" />{state.text}</span>
          <span className="rt-req" aria-live="off"><b>Prompt</b> “{prompt.slice(0, typed)}<em className="rt-caret" />”</span>
          <span className="rt-cost" title="The estimate is shown before every build">est. <b>{cost}</b>/{scenario.credits} credits</span>
        </div>
        <div className="rt-body">
          <ol className="rt-log" ref={logRef} aria-label="Build log, an illustration">
            {scenario.lines.slice(0, shown).map((l, i) => (
              <li key={`${sIdx}-${i}`} className={`rt-l rt-${l.kind}`}>
                {l.kind === 'err' ? <IconErr /> : l.kind === 'fix' ? <IconFix /> : <IconOk />}<span>{l.text}</span><time>{tc(l.t)}</time>
              </li>
            ))}
            {phase !== 'done' && phase !== 'typing' && <li className="rt-l rt-wait" aria-hidden="true"><i /><i /><i /></li>}
          </ol>
          <div className="rt-prev">
            <div className="rt-url"><span>wyberai.com/app/{scenario.host}</span><em className={phase === 'done' ? 'on' : ''}>{phase === 'done' ? 'live' : 'building'}</em></div>
            <div className="rt-app" data-stage={stage}>
              {scenario.id === 'dues' && <Dues stage={stage} />}
              {scenario.id === 'book' && <Book stage={stage} />}
              {scenario.id === 'stock' && <Stock stage={stage} />}
            </div>
            {phase === 'done' && <p className="rt-hint">It is live. Click around.</p>}
          </div>
        </div>
      </div>
      <p className="rt-cap">An illustration of a typical small build. Real builds vary in size and cost.</p>
    </div>
  )
}

/* ---------------- the three little apps (real state, they work) ---------------- */
const R = (stage: number, n: number) => (stage >= n ? 'rt-r on' : 'rt-r')
const money = (n: number) => '$' + n.toLocaleString('en-US')

function Dues({ stage }: { stage: number }) {
  const [rows, setRows] = useState([
    { c: 'Hartwell & Co', a: 4200, d: 'Dec 02', s: 'overdue' }, { c: 'Northgate Coffee', a: 860, d: 'Dec 09', s: 'unpaid' },
    { c: 'Juniper Labs', a: 12500, d: 'Dec 14', s: 'unpaid' }, { c: 'Pelham Studio', a: 1150, d: 'Dec 18', s: 'paid' }, { c: 'Corbel Freight', a: 3780, d: 'Dec 21', s: 'unpaid' },
  ])
  const sum = (f: (s: string) => boolean) => rows.filter(r => f(r.s)).reduce((n, r) => n + r.a, 0)
  return (
    <div className="ra">
      <div className={`${R(stage, 1)} ra-h`}><b>Dues</b><span>December</span></div>
      <div className={`${R(stage, 2)} ra-stats`}>
        <div className="bad"><small>Overdue</small><b>{money(sum(s => s === 'overdue'))}</b></div>
        <div><small>Unpaid</small><b>{money(sum(s => s === 'unpaid'))}</b></div>
        <div className="ok"><small>Paid</small><b>{money(sum(s => s === 'paid'))}</b></div>
      </div>
      <div className="ra-tbl">
        {rows.map((r, i) => (
          <div key={r.c} className={`${R(stage, 2)} ra-row`} style={{ transitionDelay: `${i * 70}ms` }}>
            <span>{r.c}</span><span>{money(r.a)}</span><span className="mut">{r.d}</span>
            <em className={`s-${r.s}`}>{r.s}</em>
            <button type="button" disabled={r.s === 'paid' || stage < 4} onClick={() => setRows(rs => rs.map((x, j) => (j === i ? { ...x, s: 'paid' } : x)))}>{r.s === 'paid' ? 'Paid' : 'Mark paid'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}

const SLOTS = ['10:00', '11:00', '12:00', '14:00', '15:00']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
function Book({ stage }: { stage: number }) {
  const [taken] = useState(() => new Set(['Mon10:00', 'Mon14:00', 'Tue11:00', 'Wed12:00', 'Wed15:00', 'Thu10:00', 'Fri14:00']))
  const [pick, setPick] = useState<string | null>(null)
  const [svc, setSvc] = useState('Cut')
  return (
    <div className="ra">
      <div className={`${R(stage, 1)} ra-h`}><b>Chairside</b><span>Book a chair</span></div>
      <div className={`${R(stage, 2)} ra-chips`}>{['Cut', 'Colour', 'Style'].map(s => <button type="button" key={s} className={svc === s ? 'on' : ''} disabled={stage < 4} onClick={() => setSvc(s)}>{s}</button>)}</div>
      <div className={`${R(stage, 2)} ra-cal`}>
        {DAYS.map(d => <b key={d}>{d}</b>)}
        {SLOTS.flatMap(t => DAYS.map(d => {
          const k = d + t; const off = taken.has(k)
          return <button type="button" key={k} disabled={off || stage < 4} className={pick === k ? 'on' : off ? 'off' : ''} onClick={() => setPick(k)}>{t}</button>
        }))}
      </div>
      <div className={`${R(stage, 3)} ra-foot`}><span>{pick ? `${svc}, ${pick.slice(0, 3)} ${pick.slice(3)}` : 'Pick a time'}</span><button type="button" className="go" disabled={!pick || stage < 4}>{pick ? 'Confirm' : 'Confirm'}</button></div>
    </div>
  )
}

function Stock({ stage }: { stage: number }) {
  const [items, setItems] = useState([
    { n: 'Linen apron', q: 14, min: 6 }, { n: 'Ceramic mug', q: 3, min: 8 }, { n: 'Tote bag', q: 22, min: 10 }, { n: 'Candle, cedar', q: 5, min: 6 }, { n: 'Notebook', q: 31, min: 12 },
  ])
  const low = items.filter(i => i.q < i.min).length
  const bump = (i: number, d: number) => setItems(xs => xs.map((x, j) => (j === i ? { ...x, q: Math.max(0, x.q + d) } : x)))
  return (
    <div className="ra">
      <div className={`${R(stage, 1)} ra-h`}><b>Stockroom</b><span className={low ? 'bad' : 'ok'}>{low ? `${low} low` : 'all stocked'}</span></div>
      <div className="ra-tbl">
        {items.map((it, i) => (
          <div key={it.n} className={`${R(stage, 2)} ra-row ra-stk`} style={{ transitionDelay: `${i * 70}ms` }}>
            <span>{it.n}</span>
            <span className="bar"><i style={{ width: `${Math.min(100, (it.q / (it.min * 2.4)) * 100)}%` }} className={it.q < it.min ? 'lo' : ''} /></span>
            <span className="mut">{it.q}</span>
            <span className="pm"><button type="button" aria-label={`Remove one ${it.n}`} disabled={stage < 4} onClick={() => bump(i, -1)}>−</button><button type="button" aria-label={`Add one ${it.n}`} disabled={stage < 4} onClick={() => bump(i, 1)}>+</button></span>
          </div>
        ))}
      </div>
      <div className={`${R(stage, 3)} ra-foot`}><span>{low ? 'Reorder soon: ' + items.filter(i => i.q < i.min).map(i => i.n).join(', ') : 'Nothing to reorder'}</span></div>
    </div>
  )
}
