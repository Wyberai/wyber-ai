// The home screen of a generated app: one of six working screens, chosen by the job (see work.ts).
// Same rules as the other runtime files: a String.raw template, NO backticks and NO ${ sequences inside it.

export const HOME_TSX = String.raw`import { useState } from 'react'
import { ArrowRight, MessageCircle, Minus, Plus, Search } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Input, StatBlock } from '../wyber-ui'
import { APP, type Entity, type Row } from '../schema'
import { list } from '../lib/db'
import { attention, dueLabel, formatMoney, formatValue, hasSample, isEmpty, isFinal, isOverdue, metricValue, reminderEligible, reminderLink, titleOf } from '../lib/logic'
import type { Api } from './api'
import FormDialog from './FormDialog'

type Props = { api: Api; entity: Entity; add: () => void }

const DAY = 86400000
const isoDay = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const todayIso = () => isoDay(new Date())
const niceDate = (iso: string) => {
  const d = new Date(iso + 'T00:00:00')
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}
const dateIdOf = (e: Entity) => e.due || (e.fields.find(f => f.type === 'date') || { id: '' }).id
// A log is dated by when each entry happened, not by when it is due.
const entryDateOf = (e: Entity) => (e.fields.find(f => f.type === 'date' && f.id !== e.due) || { id: dateIdOf(e) }).id
const amountOf = (e: Entity, r: Row) => (e.amount ? Number(r[e.amount]) || 0 : 0)

// A short second line for a row: up to two filled values that are not its name.
function detail(api: Api, entity: Entity, row: Row, skip: string[]): string {
  return entity.fields
    .filter(f => f.id !== entity.title && !skip.includes(f.id) && f.type !== 'longtext' && f.type !== 'phone')
    .map(f => { const v = formatValue(api.store, entity, f, row); return v && f.type === 'date' ? f.label + ' ' + niceDate(v) : v })
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ')
}

function Line({ api, entity, row, note, right }: { api: Api; entity: Entity; row: Row; note: string; right?: string }) {
  const remind = reminderEligible(entity, row) ? reminderLink(api.store, entity, row) : ''
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{titleOf(entity, row)}{row.demo ? <Badge variant="outline" className="ml-2">Demo</Badge> : null}</p>
        {note ? <p className={'text-xs ' + (isOverdue(entity, row) ? 'text-destructive' : 'text-muted-foreground')}>{note}</p> : null}
      </div>
      <div className="flex items-center gap-3">
        {right ? <p className="text-sm font-semibold tabular-nums text-foreground">{right}</p> : null}
        {remind ? (
          <a href={remind} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm text-foreground hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"><MessageCircle size={14} aria-hidden="true" />Remind</a>
        ) : null}
        <Button variant="outline" size="sm" aria-label={'Open ' + titleOf(entity, row) + ' in ' + entity.label} onClick={() => api.go(entity.id)}>Open<ArrowRight size={14} aria-hidden="true" /></Button>
      </div>
    </li>
  )
}

function Nothing({ entity, add }: { entity: Entity; add: () => void }) {
  return <EmptyState title={'No ' + entity.label.toLowerCase() + ' yet'} description={'Your first ' + entity.singular.toLowerCase() + ' will show here.'} action={<Button onClick={add}><Plus size={16} aria-hidden="true" />{'Add ' + entity.singular.toLowerCase()}</Button>} />
}

// ── Stage board: where each piece of work has got to ──
function Board({ api, entity, add }: Props) {
  const rows = list(api.store, entity.id)
  const field = entity.fields.find(f => f.id === entity.status)
  if (!field || rows.length === 0) return <Nothing entity={entity} add={add} />
  return (
    <section aria-label={entity.label + ' by stage'} className="relative flex items-start gap-3 overflow-x-auto pb-3">
      {(field.options || []).map(stage => {
        const here = rows.filter(r => String(r[field.id]) === stage)
        return (
          <div key={stage} className="w-64 shrink-0 rounded-xl border border-border bg-muted/50 p-3 xl:w-auto xl:min-w-0 xl:flex-1">
            <div className="mb-3 flex items-center justify-between gap-2 border-b-2 border-primary pb-2">
              <h2 className="truncate text-sm font-semibold text-foreground">{stage}</h2>
              <span className="text-sm tabular-nums text-muted-foreground">{here.length}</span>
            </div>
            <ul className="space-y-2">
              {here.map(r => (
                <li key={r.id} className="rounded-lg border border-border bg-card p-3">
                  <button type="button" onClick={() => api.go(entity.id)} className="block w-full truncate text-left text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">{titleOf(entity, r)}</button>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{detail(api, entity, r, [field.id])}</p>
                  {isOverdue(entity, r) ? <p className="mt-1 text-xs font-medium text-destructive">Overdue</p> : null}
                  <label className="sr-only" htmlFor={'home-move-' + r.id}>{'Move ' + titleOf(entity, r) + ' to a stage'}</label>
                  <select id={'home-move-' + r.id} value={stage} onChange={e => api.update(entity.id, r.id, { ...r, [field.id]: e.target.value })} className="mt-2 h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {(field.options || []).map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </li>
              ))}
              {here.length === 0 ? <li className="px-1 py-3 text-center text-xs text-muted-foreground">Nothing here</li> : null}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

// ── Schedule: what is on today and in the days ahead ──
function Agenda({ api, entity, add }: Props) {
  const dateId = dateIdOf(entity)
  const rows = list(api.store, entity.id).filter(r => r[dateId])
  const week = Array.from({ length: 7 }, (_, i) => isoDay(new Date(Date.now() + i * DAY)))
  const [picked, setPicked] = useState(week[0])
  if (list(api.store, entity.id).length === 0) return <Nothing entity={entity} add={add} />
  const on = (day: string) => rows.filter(r => String(r[dateId]).slice(0, 10) === day)
  const missed = rows.filter(r => String(r[dateId]).slice(0, 10) < week[0] && Boolean(entity.status) && !isFinal(entity, r))
  const later = rows.filter(r => String(r[dateId]).slice(0, 10) > week[6]).sort((a, b) => String(a[dateId]).localeCompare(String(b[dateId])))
  const shown = on(picked)
  return (
    <div className="space-y-6">
      <div role="group" aria-label="Choose a day" className="flex gap-2 overflow-x-auto pb-1">
        {week.map((day, i) => (
          <button key={day} type="button" aria-pressed={picked === day} onClick={() => setPicked(day)} className={'min-w-[5.5rem] flex-1 rounded-xl border px-3 py-3 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ' + (picked === day ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground')}>
            <span className="block text-xs">{i === 0 ? 'Today' : niceDate(day)}</span>
            <span className="mt-1 block font-display text-2xl font-semibold tabular-nums">{on(day).length}</span>
          </button>
        ))}
      </div>
      <section aria-label={'Schedule for ' + niceDate(picked)} className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-foreground">{picked === week[0] ? 'Today' : niceDate(picked)}</h2>
        {shown.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">Nothing on this day.</p> : (
          <ul className="divide-y divide-border rounded-xl border-l-4 border-primary bg-card">{shown.map(r => <Line key={r.id} api={api} entity={entity} row={r} note={detail(api, entity, r, [dateId])} />)}</ul>
        )}
      </section>
      {missed.length > 0 ? (
        <section aria-label="Not finished from earlier days" className="space-y-3">
          <h2 className="text-sm font-semibold text-destructive">Not finished from earlier days</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">{missed.map(r => <Line key={r.id} api={api} entity={entity} row={r} note={niceDate(String(r[dateId]).slice(0, 10))} />)}</ul>
        </section>
      ) : null}
      {later.length > 0 ? (
        <section aria-label="Later" className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Later</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">{later.slice(0, 6).map(r => <Line key={r.id} api={api} entity={entity} row={r} note={niceDate(String(r[dateId]).slice(0, 10))} />)}</ul>
        </section>
      ) : null}
    </div>
  )
}

// ── Ledger: who owes what, oldest first ──
function Ledger({ api, entity, add }: Props) {
  const all = list(api.store, entity.id)
  if (all.length === 0) return <Nothing entity={entity} add={add} />
  const open = all.filter(r => !isFinal(entity, r) && amountOf(entity, r) > 0)
  const total = (rows: Row[]) => rows.reduce((n, r) => n + amountOf(entity, r), 0)
  const dateId = dateIdOf(entity)
  const soon = isoDay(new Date(Date.now() + 7 * DAY))
  const groups = [
    { name: 'Overdue', rows: open.filter(r => isOverdue(entity, r)) },
    { name: 'Due in the next 7 days', rows: open.filter(r => !isOverdue(entity, r) && entity.due && r[entity.due] && String(r[entity.due]) <= soon) },
    { name: 'Later or no due date', rows: open.filter(r => !isOverdue(entity, r) && !(entity.due && r[entity.due] && String(r[entity.due]) <= soon)) },
  ]
  const label = (entity.fields.find(f => f.id === entity.amount) || { label: 'Amount' }).label
  return (
    <div className="space-y-6">
      <div className="border-y-2 border-foreground py-5">
        <p className="text-sm text-muted-foreground">{label + ', not yet settled'}</p>
        <p className="mt-1 font-display text-4xl font-semibold tabular-nums text-foreground md:text-6xl">{formatMoney(total(open))}</p>
        <p className="mt-1 text-sm text-muted-foreground">{open.length + ' ' + (open.length === 1 ? entity.singular.toLowerCase() : entity.label.toLowerCase())}</p>
      </div>
      {open.length === 0 ? <p className="text-sm text-muted-foreground">Nothing is waiting to be settled.</p> : null}
      {groups.filter(g => g.rows.length > 0).map(g => (
        <section key={g.name} aria-label={g.name}>
          <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
            <h2 className={'text-sm font-semibold ' + (g.name === 'Overdue' ? 'text-destructive' : 'text-foreground')}>{g.name}</h2>
            <p className="text-sm font-semibold tabular-nums text-foreground">{formatMoney(total(g.rows))}</p>
          </div>
          <ul className="divide-y divide-border">
            {g.rows.sort((a, b) => String(a[dateId] || '9999').localeCompare(String(b[dateId] || '9999'))).map(r => (
              <Line key={r.id} api={api} entity={entity} row={r} right={formatMoney(amountOf(entity, r))}
                note={entity.due && r[entity.due] ? dueLabel(Math.round((Date.parse(String(r[entity.due])) - Date.parse(todayIso())) / DAY)) : detail(api, entity, r, [entity.amount || ''])} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

// ── Daily log: add today's entry, then read back by day ──
function Log({ api, entity, add }: Props) {
  const dateId = entryDateOf(entity)
  const all = list(api.store, entity.id)
  const todays = all.filter(r => String(r[dateId] || '').slice(0, 10) === todayIso())
  const sorted = [...all].filter(r => r[dateId]).sort((a, b) => String(b[dateId]).localeCompare(String(a[dateId]))).slice(0, 30)
  const days = sorted.reduce<string[]>((out, r) => { const d = String(r[dateId]).slice(0, 10); return out.includes(d) ? out : out.concat(d) }, [])
  const summed = entity.fields.find(f => f.id === entity.amount) || entity.fields.find(f => f.type === 'money') || entity.fields.find(f => f.type === 'number')
  const sum = (rows: Row[]) => (summed ? rows.reduce((n, r) => n + (Number(r[summed.id]) || 0), 0) : 0)
  const show = (n: number) => (summed && summed.type === 'money' ? formatMoney(n) : n.toLocaleString('en-IN'))
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <button type="button" onClick={add} className="flex w-full items-center justify-between gap-4 rounded-3xl bg-primary px-6 py-5 text-left text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <span>
          <span className="block font-display text-xl font-semibold">{'Add ' + entity.singular.toLowerCase() + ' for today'}</span>
          <span className="mt-1 block text-sm">{todays.length + ' so far today' + (summed ? ' · ' + summed.label + ' ' + show(sum(todays)) : '')}</span>
        </span>
        <Plus size={28} aria-hidden="true" />
      </button>
      {all.length === 0 ? <Nothing entity={entity} add={add} /> : (
        <ol className="space-y-6 border-l-2 border-border pl-5">
          {days.map(day => {
            const rows = sorted.filter(r => String(r[dateId]).slice(0, 10) === day)
            return (
              <li key={day} className="relative">
                <span aria-hidden="true" className="absolute -left-[1.72rem] top-1.5 h-3 w-3 rounded-full bg-primary" />
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-sm font-semibold text-foreground">{day === todayIso() ? 'Today' : niceDate(day)}</h2>
                  {summed ? <p className="text-sm tabular-nums text-muted-foreground">{summed.label + ' ' + show(sum(rows))}</p> : null}
                </div>
                <ul className="mt-2 divide-y divide-border rounded-xl border border-border bg-card">{rows.map(r => <Line key={r.id} api={api} entity={entity} row={r} note={detail(api, entity, r, [dateId, summed ? summed.id : ''])} right={summed && r[summed.id] !== undefined ? show(Number(r[summed.id]) || 0) : undefined} />)}</ul>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

// ── Directory: find one record fast ──
function Directory({ api, entity, add }: Props) {
  const [query, setQuery] = useState('')
  const all = list(api.store, entity.id)
  if (all.length === 0) return <Nothing entity={entity} add={add} />
  const q = query.trim().toLowerCase()
  const found = all
    .filter(r => !q || entity.fields.some(f => formatValue(api.store, entity, f, r).toLowerCase().includes(q)))
    .sort((a, b) => titleOf(entity, a).localeCompare(titleOf(entity, b)))
  const initial = (r: Row) => (titleOf(entity, r).trim().charAt(0) || '#').toLocaleUpperCase()
  const letters = found.reduce<string[]>((out, r) => (out.includes(initial(r)) ? out : out.concat(initial(r))), [])
  return (
    <section aria-label={'Find ' + entity.label.toLowerCase()} className="space-y-4">
      <div className="relative">
        <label htmlFor="home-search" className="sr-only">{'Search ' + entity.label.toLowerCase()}</label>
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input id="home-search" value={query} onChange={e => setQuery(e.target.value)} placeholder={'Search ' + all.length + ' ' + entity.label.toLowerCase()} className="h-14 pl-12 text-base" />
      </div>
      {found.length === 0 ? <p className="text-sm text-muted-foreground">Nothing matches.</p> : letters.map(letter => (
        <div key={letter} className="grid grid-cols-[2.5rem_1fr] gap-2">
          <h2 className="pt-3 font-display text-xl font-semibold text-muted-foreground">{letter}</h2>
          <ul className="divide-y divide-border border-t border-border">{found.filter(r => initial(r) === letter).map(r => <Line key={r.id} api={api} entity={entity} row={r} note={detail(api, entity, r, [])} />)}</ul>
        </div>
      ))}
    </section>
  )
}

// ── Daily round: one line per person, tap to mark what they took today ──
function Round({ api, add }: Props) {
  const run = APP.billRun!
  const party = APP.entities.find(e => e.id === run.party)!
  const source = APP.entities.find(e => e.id === run.source)!
  const [query, setQuery] = useState('')
  const people = list(api.store, party.id).filter(p => titleOf(party, p).toLowerCase().includes(query.trim().toLowerCase()))
  const today = list(api.store, source.id).filter(r => String(r[run.sourceDate] || '') === todayIso())
  const units = (r: Row) => (run.quantity && r[run.quantity] !== '' && r[run.quantity] != null ? Number(r[run.quantity]) || 0 : 1)
  const of = (id: string) => today.filter(r => r[run.sourceParty] === id)
  const more = (person: Row) => {
    const entry: Record<string, unknown> = { [source.title]: titleOf(party, person) + ', ' + todayIso(), [run.sourceParty]: person.id, [run.sourceDate]: todayIso() }
    if (run.quantity) entry[run.quantity] = 1
    for (const f of source.fields) if (f.type === 'select' && f.options) entry[f.id] = f.options[0]
    api.create(source.id, entry)
  }
  const less = (person: Row) => {
    const last = of(person.id)[0]
    if (!last) return
    if (run.quantity && units(last) > 1) api.update(source.id, last.id, { ...last, [run.quantity]: units(last) - 1 })
    else api.remove(source.id, [last.id])
  }
  if (list(api.store, party.id).length === 0) return <Nothing entity={party} add={() => api.go(party.id)} />
  const total = today.reduce((n, r) => n + units(r), 0)
  return (
    <section aria-label="Today" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-foreground">{'Today, ' + niceDate(todayIso())}</h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">{total + ' marked so far'}</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={'Find a ' + party.singular.toLowerCase()} aria-label={'Find a ' + party.singular.toLowerCase()} className="pl-9" />
        </div>
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {people.map(person => {
          const count = of(person.id).reduce((n, r) => n + units(r), 0)
          return (
            <li key={person.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground">{titleOf(party, person)}</span>
                <span className="block truncate text-xs text-muted-foreground">{Number(person[run.rate]) > 0 ? formatMoney(Number(person[run.rate])) + ' each' : 'No price yet'}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => less(person)} disabled={count === 0} aria-label={'One less for ' + titleOf(party, person)}><Minus size={16} aria-hidden="true" /></Button>
                <span className="w-8 text-center text-base font-semibold text-foreground">{count}</span>
                <Button size="sm" onClick={() => more(person)} aria-label={'One more for ' + titleOf(party, person)}><Plus size={16} aria-hidden="true" /></Button>
              </span>
            </li>
          )
        })}
      </ul>
      <Button variant="outline" size="sm" onClick={add}>{'Add a ' + source.singular.toLowerCase() + ' with details'}</Button>
    </section>
  )
}

const SCREENS = { board: Board, agenda: Agenda, ledger: Ledger, log: Log, directory: Directory, round: Round }

export default function HomePage({ api }: { api: Api }) {
  const { store } = api
  const empty = isEmpty(store)
  const entity = APP.entities.find(e => e.id === APP.layout.focus) || APP.entities[0]
  const [adding, setAdding] = useState(false)
  const [initial, setInitial] = useState<Record<string, string>>({})
  // A new entry starts on today's date where the list has one.
  const add = () => { const d = entryDateOf(entity); setInitial(APP.layout.work === 'log' && d ? { [d]: todayIso() } : {}); setAdding(true) }
  const Work = SCREENS[APP.layout.work] || Directory

  // Never an orphan row: 2, 4 and 6 fill two or four columns; 3 fills three; 5 is three over two, each row full width.
  const shown = APP.metrics.slice(0, 6)
  const n = shown.length
  const gridCls = n === 5 ? 'grid grid-cols-2 gap-4 lg:grid-cols-6' : n === 3 || n === 6 ? 'grid grid-cols-2 gap-4 lg:grid-cols-3' : n === 2 ? 'grid grid-cols-2 gap-4 lg:grid-cols-2' : n === 1 ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-2 gap-4 lg:grid-cols-4'
  const spanCls = (i: number) => (n === 5 ? (i < 3 ? 'lg:col-span-2' : 'lg:col-span-3') + (i === 4 ? ' col-span-2' : '') : n === 3 && i === 2 ? 'col-span-2 lg:col-span-1' : '')
  // On a wide screen the numbers sit in one row, so they never push the work off the screen.
  const wide = n === 5 ? ' xl:grid-cols-5' : n === 6 ? ' xl:grid-cols-6' : n === 4 ? ' xl:grid-cols-4' : ''
  const metrics = (
    <section aria-label="Numbers" className={gridCls + wide + ' max-md:order-1'}>
      {shown.map((m, i) => {
        const v = metricValue(store, m)
        return (
          <Card key={m.id} className={'px-4 py-3 ' + spanCls(i) + (n === 5 ? ' xl:col-span-1' : '')}>
            <StatBlock value={m.money ? formatMoney(v) : v} label={m.label} />
          </Card>
        )
      })}
    </section>
  )
  // The board, schedule and ledger already put late work in front of the reader.
  const due = APP.layout.work === 'log' || APP.layout.work === 'directory' ? attention(store) : []
  const needs = due.length > 0 ? (
    <section aria-label="Needs attention" className="space-y-3">
      <h2 className="font-display text-lg font-semibold text-foreground">Needs attention</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {due.map(d => <Line key={d.entity.id + d.row.id} api={api} entity={d.entity} row={d.row} note={d.entity.singular + ' - ' + dueLabel(d.days)} />)}
      </ul>
    </section>
  ) : null
  const others = APP.entities.filter(e => e.id !== entity.id)
  const shortcuts = others.length > 0 ? (
    <section aria-label="Shortcuts" className="grid gap-3 sm:grid-cols-2">
      {others.map((e, i) => (
        <button key={e.id} type="button" onClick={() => api.go(e.id)} className={'flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left hover:border-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring' + (others.length % 2 === 1 && i === others.length - 1 ? ' sm:col-span-2' : '')}>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{e.label}</span>
            <span className="block truncate text-xs text-muted-foreground">{list(store, e.id).length + ' saved'}</span>
          </span>
          <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        </button>
      ))}
    </section>
  ) : null

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{store.settings.businessName ? store.settings.businessName : APP.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{APP.homeIntro}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {hasSample(store) ? null : <Button variant="outline" onClick={api.loadSample}>Load sample data (demo)</Button>}
          {APP.layout.work === 'log' || APP.layout.work === 'round' ? null : <Button onClick={add}><Plus size={16} aria-hidden="true" />{'Add ' + entity.singular.toLowerCase()}</Button>}
        </div>
      </header>
      {empty ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">Nothing saved yet. Start with your own first record, or load sample data to look around. Sample rows are marked Demo and can be removed in one click.</p>
      ) : hasSample(store) ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">You are looking at sample data marked Demo. Your own entries stay when you remove it.</p>
          <Button variant="outline" size="sm" onClick={api.removeSample}>Remove sample data</Button>
        </div>
      ) : null}
      {APP.layout.home === 'metrics-first' ? metrics : null}
      <Work api={api} entity={entity} add={add} />
      {needs}
      {APP.layout.home === 'metrics-first' ? null : metrics}
      {shortcuts}
      <FormDialog entity={entity} store={store} row={null} initial={initial} open={adding} onClose={() => setAdding(false)}
        onSave={values => { api.create(entity.id, values); setAdding(false) }} />
    </div>
  )
}
`
