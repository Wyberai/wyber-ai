'use client'
import Link from 'next/link'
import { useState } from 'react'
import { DeskShell, send, showTime, useNow } from '@/components/desk/DeskShell'
import Outreach, { type Offer, type PlayChoice } from './Outreach'
import IndiaCall from '@/components/desk/IndiaCall'
import BrowserCall from '@/components/desk/BrowserCall'
import SequencePicker, { type Running } from './SequencePicker'
import NextInQueue from '../../queue/NextInQueue'
import DraftCard, { type DraftView } from '../../followups/DraftCard'
import { bookingLink } from '@/lib/desk/agent-rules'
import { stageTone } from '../../LeadsClient'
import {
  BUDGETS, doNotCall, OUTCOME_LABEL, OUTCOMES, PLATFORMS, SDR_STAGES, TIMELINES,
  type DeskActivity, type DeskLead, type DeskUser, type Outcome,
} from '@/lib/desk/rules'
import { STAGE_LABEL, STAGES } from '@/lib/crm/stages'
import { dialable, MARKETS, marketNow } from '@/lib/desk/dialer'
import { isWaiting, LATE_AFTER_MIN, minutesBetween, showWait, whatsappLink } from '@/lib/desk/speed'
import { fill, varsFor } from '@/lib/desk/plays'

const KIND: Record<string, string> = { call: 'Call', note: 'Note', email: 'Email', whatsapp: 'WhatsApp', meeting: 'Meeting', system: 'System' }
type Filter = 'all' | 'call' | 'email' | 'whatsapp' | 'note'
const NEXT = ['Call back', 'Send details', 'Book meeting', 'Send WhatsApp', 'Send email']

const details = (l: DeskLead) => ({
  name: l.name ?? '', company: l.company ?? '', title: l.title ?? '', phone: l.phone ?? '', email: l.email ?? '', country: l.country ?? '',
  need: l.need ?? '', current_process: l.current_process ?? '', platform: l.platform ?? '', budget_band: l.budget_band ?? '', timeline: l.timeline ?? '', decision_maker: l.decision_maker ?? '',
})
const emptyCall = { outcome: '' as '' | Outcome, note: '', duration_min: '', stage: '', next_action: '', at: '' }

export default function LeadClient({ user, lead: first, activities, plays, drafts = [], calling = false, india = null, sequences = [], running = null }: { india?: { browser: boolean } | null; calling?: boolean; sequences?: { id: string; name: string }[]; running?: Running | null; user: DeskUser; lead: DeskLead; activities: DeskActivity[]; plays: PlayChoice[]; drafts?: DraftView[] }) {
  const [copied, setCopied] = useState(false)
  const [offer, setOffer] = useState<Offer>(null)
  const now = useNow()
  const [lead, setLead] = useState(first)
  const [history, setHistory] = useState(activities)
  const [filter, setFilter] = useState<Filter>('all')
  const [form, setForm] = useState(() => details(first))
  const [call, setCall] = useState(emptyCall)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'' | 'call' | 'details' | 'note'>('')
  const [error, setError] = useState<{ where: string; text: string } | null>(null)
  const [saved, setSaved] = useState('')

  const blocked = doNotCall(lead)
  const digits = (lead.phone ?? '').replace(/[^\d+]/g, '')
  const where = dialable(lead.phone, lead.country)
  const there = where && now ? marketNow(where.market, now) : null
  const hello = plays.find(p => p.key === 'info_request')?.whatsapp
  const wa = whatsappLink(lead.phone, isWaiting(lead) && hello ? fill(hello, varsFor(lead, user.name)) : '')
  const waited = isWaiting(lead) && now ? minutesBetween(lead.enquired_at!, now) : null
  const answered = () => setLead(l => (isWaiting(l) ? { ...l, answered_at: new Date().toISOString() } : l))
  async function touched() {
    const r = await send<{ activity: DeskActivity }>('POST', `/api/desk/leads/${lead.id}/touch`, {})
    if (!r.error) { setHistory(h => [r.activity, ...h]); answered() }
  }
  const stages = user.role === 'sdr' ? SDR_STAGES : STAGES
  const shown = history.filter(a => filter === 'all' || a.kind === filter)
  const fail = (where: string, text: string) => { setError({ where, text }); setSaved('') }

  async function log(where: 'call' | 'note', body: Record<string, unknown>) {
    setBusy(where); setError(null); setSaved('')
    const r = await send<{ activity: DeskActivity; lead: DeskLead; email?: Offer; warning?: string }>('POST', `/api/desk/leads/${lead.id}/log`, body)
    setBusy('')
    if (r.error) return fail(where, r.error)
    setHistory(h => [r.activity, ...h]); setLead(r.lead); setSaved(where)
    if (where === 'call') answered()
    if (where === 'call') setOffer(r.email ?? null)
    if (r.warning) setError({ where, text: r.warning })
    if (where === 'call') setCall(emptyCall); else setNote('')
  }

  function saveCall(e: React.FormEvent) {
    e.preventDefault()
    if (!call.outcome) return fail('call', 'Pick an outcome')
    // The browser's date field is in the reader's own time zone; send a full timestamp.
    log('call', { outcome: call.outcome, note: call.note, duration_min: call.duration_min, stage: call.stage || undefined, next_action: call.next_action, next_action_at: call.at ? new Date(call.at).toISOString() : '' })
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault()
    setBusy('details'); setError(null); setSaved('')
    const r = await send<{ lead: DeskLead }>('PATCH', `/api/desk/leads/${lead.id}`, form)
    setBusy('')
    if (r.error) return fail('details', r.error)
    setLead(r.lead); setForm(details(r.lead)); setSaved('details')
  }

  const text = (k: keyof ReturnType<typeof details>, label: string) => (
    <label className="desk-field">{label}<input className="desk-input" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>
  )
  const choice = (k: 'platform' | 'budget_band' | 'timeline', label: string, options: readonly string[]) => (
    <label className="desk-field">{label}
      <select className="desk-input" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })}>
        <option value="">Not asked yet</option>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </label>
  )
  const message = (where: string, ok: string) => <>
    {error?.where === where && <div className="desk-error" role="alert">{error.text}</div>}
    {saved === where && <div className="desk-note" role="status">{ok}</div>}
  </>

  return (
    <DeskShell user={user} active="leads" eyebrow={['Lead', lead.company].filter(Boolean).join(' · ')} title={lead.name}
      actions={<>
        {digits && !blocked && (calling && where?.market === 'US'
          ? <BrowserCall leadId={lead.id} label={`Call ${lead.phone}`} />
          : india && where?.market === 'IN' && lead.enquired_at
          ? <IndiaCall leadId={lead.id} label={`Call ${lead.phone}`} browser={india.browser} />
          : <a className="desk-btn" data-main="true" href={`tel:${digits}`}>Call {lead.phone}</a>)}
        {wa && !blocked && <a className="desk-btn" href={wa} target="_blank" rel="noreferrer" onClick={touched}>WhatsApp</a>}
        {lead.email && !blocked && <a className="desk-btn" href={`mailto:${lead.email}`}>Email</a>}
        {!blocked && <button type="button" className="desk-btn" onClick={() => navigator.clipboard.writeText(bookingLink(lead)).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy booking link'}</button>}
        <Link className="desk-btn" href="/desk">Back to leads</Link>
      </>}>
      <NextInQueue id={lead.id} />
      <div className="desk-row">
        <span className="desk-chip" data-tone={stageTone(lead.stage)}>{STAGE_LABEL[lead.stage]}</span>
        <span className="desk-chip">{lead.source}</span>
        {waited !== null && <span className="desk-chip" data-tone={waited >= LATE_AFTER_MIN ? 'bad' : 'warn'}>Waiting {showWait(waited)}</span>}
        {where && there && !blocked && <span className="desk-chip" data-tone={there.open ? 'ok' : 'warn'}>{MARKETS[where.market].name} {there.time}{there.open ? '' : ' · outside calling hours'}</span>}
        {lead.next_action && <span className="desk-chip">Next: {lead.next_action}{lead.next_action_at ? ` · ${showTime(lead.next_action_at, now)}` : ''}</span>}
      </div>
      {isWaiting(lead) && lead.enquiry && <div className="desk-note" role="status"><strong>Answer them now.</strong> {lead.enquiry}</div>}
      {blocked && <div className="desk-error" role="alert"><strong>Do not contact.</strong> This person asked not to be called or messaged.</div>}

      {drafts.map(d => <DraftCard key={d.id} draft={d} linkLead={false} />)}

      <SequencePicker leadId={lead.id} options={sequences} running={running} />

      <div className="desk-lead">
        <form className="desk-card desk-col" onSubmit={saveDetails}>
          <h2>Lead details</h2>
          {text('name', 'Name')}{text('title', 'Role')}{text('company', 'Company')}{text('phone', 'Phone, with country code')}{text('email', 'Email')}{text('country', 'Country')}
          <h2 style={{ marginTop: 6 }}>What they want built</h2>
          {text('need', 'The need')}{text('current_process', 'How they do it today')}
          {choice('platform', 'Platform', PLATFORMS)}{choice('budget_band', 'Budget', BUDGETS)}{choice('timeline', 'Wants it', TIMELINES)}
          {text('decision_maker', 'Who decides')}
          {lead.notes && <div><div className="desk-eyebrow">Earlier notes</div><p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{lead.notes}</p></div>}
          {message('details', 'Details saved.')}
          <button type="submit" className="desk-btn" disabled={busy === 'details'}>{busy === 'details' ? 'Saving…' : 'Save details'}</button>
        </form>

        <section className="desk-card desk-col">
          <h2>History</h2>
          <div className="desk-row">
            {(['all', 'call', 'email', 'whatsapp', 'note'] as Filter[]).map(f => <button key={f} type="button" className="desk-btn" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f === 'call' ? 'Calls' : f === 'note' ? 'Notes' : KIND[f]}</button>)}
          </div>
          <form className="desk-row" onSubmit={e => { e.preventDefault(); log('note', { kind: 'note', note }) }}>
            <input className="desk-input" style={{ flex: '1 1 200px', width: 'auto' }} aria-label="Add a note" placeholder="Add a note" value={note} onChange={e => setNote(e.target.value)} />
            <button type="submit" className="desk-btn" disabled={!note.trim() || busy === 'note'}>Add note</button>
          </form>
          {message('note', 'Note added.')}
          {shown.length === 0 && <p className="desk-muted">Nothing here yet.</p>}
          {shown.map(a => (
            <article key={a.id} className="desk-event">
              <div className="desk-event-head">
                <div className="desk-row">
                  <span className="desk-chip" data-tone={a.outcome === 'connected' ? 'ok' : a.outcome === 'do_not_call' ? 'bad' : a.kind === 'call' ? 'warn' : undefined}>{KIND[a.kind] ?? a.kind}</span>
                  <strong>{a.outcome ? OUTCOME_LABEL[a.outcome as Outcome] ?? a.outcome : ''}{a.duration_min !== null && a.duration_min !== undefined ? ` · ${a.duration_min}m` : ''}</strong>
                </div>
                <time dateTime={a.created_at}>{showTime(a.created_at, now)}</time>
              </div>
              <p>{a.summary}</p>
              {a.by && <div className="desk-sub">{a.by}</div>}
            </article>
          ))}
        </section>

        <div className="desk-col">
          <form className="desk-card desk-col" onSubmit={saveCall}>
            <h2>Log a call</h2>
            {blocked ? <p className="desk-muted">Calls cannot be logged: this person asked not to be contacted.</p> : <>
              <div className="desk-two" role="group" aria-label="Outcome">
                {OUTCOMES.map(o => <button key={o} type="button" className="desk-btn" aria-pressed={call.outcome === o} onClick={() => setCall({ ...call, outcome: o })}>{OUTCOME_LABEL[o]}</button>)}
              </div>
              <label className="desk-field">What was said
                <textarea className="desk-input" rows={4} value={call.note} onChange={e => setCall({ ...call, note: e.target.value })} placeholder="Their problem, objections, what you promised" />
              </label>
              <div className="desk-two">
                <label className="desk-field">Minutes<input className="desk-input" inputMode="numeric" value={call.duration_min} onChange={e => setCall({ ...call, duration_min: e.target.value.replace(/\D/g, '') })} /></label>
                <label className="desk-field">Move stage to
                  <select className="desk-input" value={call.stage} onChange={e => setCall({ ...call, stage: e.target.value })}>
                    <option value="">Keep: {STAGE_LABEL[lead.stage]}</option>
                    {stages.filter(s => s !== lead.stage).map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                  </select>
                </label>
                <label className="desk-field">Next action
                  <select className="desk-input" value={call.next_action} onChange={e => setCall({ ...call, next_action: e.target.value })}>
                    <option value="">None</option>
                    {NEXT.map(n => <option key={n} value={n}>{n === 'Send details' ? 'Send details (emails them now)' : n}</option>)}
                  </select>
                </label>
                <label className="desk-field">When<input className="desk-input" type="datetime-local" value={call.at} onChange={e => setCall({ ...call, at: e.target.value })} /></label>
              </div>
            </>}
            {message('call', 'Call saved. It is at the top of the history.')}
            {!blocked && <button type="submit" className="desk-btn" data-main="true" disabled={busy === 'call'}>{busy === 'call' ? 'Saving…' : 'Save call'}</button>}
          </form>
          <Outreach lead={lead} sdr={user.name} plays={plays} offer={offer} onActivities={setHistory} onLead={setLead} />
          <section className="desk-card">
            <h2>Ask on this call</h2>
            <ol style={{ paddingLeft: 18, color: 'var(--app-text-2)', listStyle: 'decimal' }}>
              <li>What still gets typed twice?</li><li>Who else uses it day to day?</li><li>What happens if it stays as it is?</li><li>Who signs off the spend?</li>
            </ol>
          </section>
        </div>
      </div>
    </DeskShell>
  )
}
