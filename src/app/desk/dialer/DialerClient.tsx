'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { DeskShell, send, useNow } from '@/components/desk/DeskShell'
import { dialQueue, MARKETS, marketNow, type CallStats, type DialWhy, type Market } from '@/lib/desk/dialer'
import { OUTCOME_LABEL, OUTCOMES, type DeskLead, type DeskUser, type Outcome } from '@/lib/desk/rules'
import IndiaCall from '@/components/desk/IndiaCall'
import BrowserCall from '@/components/desk/BrowserCall'
import type { Offer } from '../leads/[id]/Outreach'

export type DialRow = DeskLead & CallStats

const WHY: Record<DialWhy, string> = { enquiry: 'Waiting to hear from us', overdue: 'Overdue', today: 'Due today', new: 'Never called', retry: 'Did not pick up' }
const LATER = [['', 'None'], ['1', 'Call back tomorrow'], ['3', 'Call back in 3 days'], ['7', 'Call back next week']] as const
const COUNTDOWN = 5
const empty = { outcome: '' as '' | Outcome, note: '', later: '', details: false }

export default function DialerClient({ user, leads: first, loadError, calling = false, india = null }: { india?: { browser: boolean } | null; calling?: boolean; user: DeskUser; leads: DialRow[]; loadError: string | null }) {
  const now = useNow()
  const [leads, setLeads] = useState(first)
  const router = useRouter()
  // A new enquiry must reach the front of the line while the SDR is calling.
  useEffect(() => { const t = setInterval(() => router.refresh(), 30_000); return () => clearInterval(t) }, [router])
  useEffect(() => setLeads(first), [first])
  const [only, setOnly] = useState<Market | null>(null)
  const [running, setRunning] = useState(false)
  const [skipped, setSkipped] = useState<string[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [dialledAt, setDialledAt] = useState<number | null>(null)
  const [auto, setAuto] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [form, setForm] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState({ dials: 0, connected: 0 })
  const [offer, setOffer] = useState<{ leadId: string; name: string; offer: NonNullable<Offer> } | null>(null)
  const [mail, setMail] = useState('')

  const queue = now ? dialQueue(leads, new Date(), only).filter(l => !skipped.includes(l.id)) : []
  // The lead on screen stays until saved or skipped, even if its hours close while you are talking.
  const [held, setHeld] = useState<(typeof queue)[number] | null>(null)
  const current = running ? (held && held.id === currentId ? held : queue[0] ?? null) : null

  useEffect(() => {
    if (current && current.id !== currentId) { setCurrentId(current.id); setHeld(current); setDialledAt(null); setForm(empty); setError('') }
  }, [current, currentId])

  // A recorded call is started by its own button, never by the countdown.
  const ownButton = !!current && ((calling && current.market === 'US') || (!!india && current.market === 'IN' && !!current.enquired_at))

  function dial() {
    if (!current) return
    setCount(null); setDialledAt(Date.now())
    window.location.href = `tel:${current.number}`
  }

  useEffect(() => {
    if (count === null) return
    if (count === 0) { if (!ownButton) dial(); else setCount(null); return }
    const t = setTimeout(() => setCount(count - 1), 1000)
    return () => clearTimeout(t)
  // dial() reads the lead on screen at the moment the count ends.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count])

  function next() {
    setCurrentId(null); setHeld(null)
    if (auto) setCount(COUNTDOWN)
  }

  function skip() {
    if (!current) return
    setCount(null)
    setSkipped(s => [...s, current.id])
    setCurrentId(null); setHeld(null)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!current) return
    if (!form.outcome) return setError('Pick an outcome')
    setBusy(true); setError('')
    const at = form.later ? new Date(Date.now() + Number(form.later) * 86_400_000).toISOString() : ''
    const minutes = dialledAt && form.outcome === 'connected' ? String(Math.min(600, Math.max(1, Math.round((Date.now() - dialledAt) / 60_000)))) : ''
    const r = await send<{ lead: DeskLead; email?: Offer; warning?: string }>('POST', `/api/desk/leads/${current.id}/log`,
      { outcome: form.outcome, note: form.note, duration_min: minutes, next_action: form.details ? 'Send details' : form.later ? 'Call back' : '', next_action_at: at })
    setBusy(false)
    if (r.error) return setError(r.error)
    const outcome = form.outcome
    setDone(d => ({ dials: d.dials + 1, connected: d.connected + (outcome === 'connected' ? 1 : 0) }))
    setLeads(all => all.map(l => (l.id === current.id ? { ...l, ...r.lead, answered_at: l.enquired_at ? new Date().toISOString() : l.answered_at, tries: l.tries + 1, today: l.today + 1, lastAt: new Date().toISOString(), lastOutcome: outcome } : l)))
    // Once rung in this sitting, a lead does not come round again.
    setSkipped(s => [...s, current.id])
    setOffer(r.email ? { leadId: current.id, name: current.name, offer: r.email } : null)
    setMail(r.warning ?? '')
    next()
  }

  async function sendOffered() {
    if (!offer) return
    setMail('Queuing…')
    const r = await send<{ message: string }>('POST', '/api/desk/send', { leadId: offer.leadId, play: offer.offer.play })
    setMail(r.error ?? r.message)
    if (!r.error) setOffer(null)
  }

  const markets = Object.keys(MARKETS) as Market[]

  return (
    <DeskShell user={user} active="dialer" eyebrow="Calling" title="Dialer"
      actions={<button type="button" className="desk-btn" data-main={!running || undefined} disabled={!now} onClick={() => { setRunning(!running); setCount(null); setCurrentId(null); setHeld(null) }}>{running ? 'Stop calling' : `Start calling · ${queue.length}`}</button>}>
      {loadError && <div className="desk-error" role="alert">The leads could not be loaded: {loadError}</div>}

      <section className="desk-card desk-col">
        <div className="desk-row" role="group" aria-label="Where to call">
          <button type="button" className="desk-btn" aria-pressed={only === null} onClick={() => setOnly(null)}>Everywhere open</button>
          {markets.map(m => {
            const s = now ? marketNow(m, new Date()) : null
            return <button key={m} type="button" className="desk-btn" aria-pressed={only === m} onClick={() => setOnly(m)}>{MARKETS[m].name}{s ? ` · ${s.time} · ${s.open ? 'open' : 'closed'}` : ''}</button>
          })}
        </div>
        <p className="desk-muted">{only ? `${MARKETS[only].hours}. ${MARKETS[only].note}` : 'Only people inside their own calling hours are offered, at most twice a day each.'}</p>
        <div className="desk-row" style={{ justifyContent: 'space-between' }}>
          <label className="desk-check"><input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); if (!e.target.checked) setCount(null) }} />Dial the next one by itself after {COUNTDOWN} seconds</label>
          <span className="desk-muted">This sitting: {done.dials} calls · {done.connected} connected</span>
        </div>
      </section>

      {offer && (
        <div className="desk-note desk-row" style={{ justifyContent: 'space-between' }}>
          <span>{offer.name}: {offer.offer.sent || offer.offer.note !== 'Ready to send' ? offer.offer.note : `send "${offer.offer.label}"?`}</span>
          {!offer.offer.sent && offer.offer.note === 'Ready to send' && <button type="button" className="desk-btn" onClick={sendOffered}>Send email</button>}
        </div>
      )}
      {mail && <div className="desk-note" role="status">{mail}</div>}

      {!running ? <section className="desk-card"><p className="desk-muted">{!now ? 'Loading…' : queue.length ? `${queue.length} to call now. Press Start calling.` : 'Nobody can be called right now.'}</p></section>
        : !current ? <section className="desk-card"><p className="desk-muted">That was the last one you can call right now.</p></section>
          : (
            <div className="desk-two">
              <section className="desk-card desk-col">
                <div><h2 style={{ margin: 0 }}>{current.name}</h2><p className="desk-muted">{[current.title, current.company].filter(Boolean).join(' · ')}</p></div>
                <div className="desk-row">
                  <span className="desk-chip" data-tone="info">{WHY[current.why]}</span>
                  <span className="desk-chip">{MARKETS[current.market].name} · {marketNow(current.market, new Date()).time} there</span>
                  <span className="desk-chip">{current.tries} earlier {current.tries === 1 ? 'call' : 'calls'}</span>
                </div>
                {count !== null ? (
                  <div className="desk-row">
                    <span role="status">Calling in {count}…</span>
                    <button type="button" className="desk-btn" onClick={() => setCount(null)}>Wait</button>
                  </div>
                ) : calling && current.market === 'US' ? <BrowserCall key={current.id} leadId={current.id} label={`${dialledAt ? 'Call again' : 'Call'} ${current.number}`} onStart={() => setDialledAt(Date.now())} />
                  : india && current.market === 'IN' && current.enquired_at ? <IndiaCall key={current.id} leadId={current.id} label={`${dialledAt ? 'Call again' : 'Call'} ${current.number}`} browser={india.browser} onStart={() => setDialledAt(Date.now())} />
                  : <button type="button" className="desk-btn" data-main="true" onClick={dial}>{dialledAt ? 'Call again' : 'Call'} {current.number}</button>}
                {current.research?.summary && <p style={{ margin: 0 }}>{current.research.summary}</p>}
                {current.need && <p style={{ margin: 0 }}><strong>Need:</strong> {current.need}</p>}
                {current.notes && <p className="desk-muted" style={{ whiteSpace: 'pre-wrap' }}>{current.notes}</p>}
                <div className="desk-row">
                  <Link className="desk-btn" href={`/desk/leads/${current.id}`} target="_blank">Full details</Link>
                  <button type="button" className="desk-btn" onClick={skip}>Skip</button>
                </div>
              </section>

              <form className="desk-card desk-col" onSubmit={save}>
                <h2>How did it go?</h2>
                <div className="desk-two" role="group" aria-label="Outcome">
                  {OUTCOMES.map(o => <button key={o} type="button" className="desk-btn" aria-pressed={form.outcome === o} onClick={() => { setCount(null); setForm({ ...form, outcome: o }) }}>{OUTCOME_LABEL[o]}</button>)}
                </div>
                <label className="desk-field">What was said
                  <textarea className="desk-input" rows={4} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
                </label>
                <label className="desk-field">Next action
                  <select className="desk-input" value={form.later} onChange={e => setForm({ ...form, later: e.target.value })}>
                    {LATER.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                  </select>
                </label>
                <label className="desk-check"><input type="checkbox" checked={form.details} onChange={e => setForm({ ...form, details: e.target.checked })} />They want details: email them now</label>
                {error && <div className="desk-error" role="alert">{error}</div>}
                <button type="submit" className="desk-btn" data-main="true" disabled={busy}>{busy ? 'Saving…' : 'Save and next'}</button>
                <p className="desk-muted">A meeting booked? Open Full details to set the stage and the time.</p>
              </form>
            </div>
          )}
    </DeskShell>
  )
}
