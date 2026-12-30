'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { DeskShell, send, showTime, useNow } from '@/components/desk/DeskShell'
import ScoreCall from './ScoreCall'
import { spendReport, type CallRow, type Cost, type Deal } from '@/lib/desk/spend'
import type { DeskUser } from '@/lib/desk/rules'

const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`

const length = (s: number | null) => (s === null ? '—' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)

export default function CallsClient({ user, calls, costs, deals, team, calling, loadError, scored = {} }: { scored?: Record<string, number>; user: DeskUser; calls: CallRow[]; costs: Cost[]; deals: Deal[]; team: { email: string; name: string }[]; calling: boolean; loadError: string | null }) {
  const router = useRouter()
  const now = useNow()
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [form, setForm] = useState({ label: '', amount: '' })
  const [message, setMessage] = useState('')
  const [playing, setPlaying] = useState<string | null>(null)
  const r = spendReport(month, costs, calls, deals)
  const nameOf = (email: string) => team.find(m => m.email === email)?.name ?? email
  const people = [...new Set(r.made.map(c => c.by))].map(by => {
    const mine = r.made.filter(c => c.by === by)
    return { by, calls: mine.length, talk: mine.reduce((n, c) => n + (c.duration_s ?? 0), 0), cost: mine.reduce((n, c) => n + Number(c.cost_usd ?? 0), 0) }
  })
  async function change(body: Record<string, unknown>) {
    const res = await send('POST', '/api/desk/costs', body)
    setMessage(res.error ?? '')
    if (!res.error) { setForm({ label: '', amount: '' }); router.refresh() }
  }

  return (
    <DeskShell user={user} active="calls" eyebrow={user.role === 'admin' ? 'Admin' : 'Team lead'} title={user.role === 'admin' ? 'Calls and spend' : 'Recorded calls'}
      actions={<label className="desk-field">Month<input className="desk-input" type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>}>
      {loadError && <div className="desk-error" role="alert">The numbers could not be loaded: {loadError}</div>}
      {!calling && <div className="desk-note" role="status">Calling is not connected yet, so no calls are recorded here. It needs the Twilio or Plivo settings.</div>}
      {user.role === 'admin' && <>
      <div className="desk-stats" data-cols="3">
        {([['Spent', money(r.spend)], ['Won', money(r.revenue)], ['Deals won', String(r.wins)], ['Back per $1', r.back === null ? '—' : money(r.back)], ['Cost per deal won', r.perWin === null ? '—' : money(r.perWin)], ['Open pipeline', money(r.pipeline)]] as const).map(([label, v]) => (
          <div key={label} className="desk-card desk-stat"><span className="desk-eyebrow">{label}</span><b>{v}</b></div>
        ))}
      </div>

      <section className="desk-card desk-col">
        <h2>Spend</h2>
        <div className="desk-row" style={{ justifyContent: 'space-between' }}><span>Calls ({r.made.length}, {r.minutes} minutes, as charged by the phone provider)</span><span>{money(r.callSpend)}</span></div>
        {r.fixed.map(c => (
          <div key={c.id} className="desk-row" style={{ justifyContent: 'space-between' }}>
            <span>{c.label}</span><span className="desk-row">{money(Number(c.amount_usd))}<button type="button" className="desk-btn" onClick={() => change({ remove: c.id })}>Remove</button></span>
          </div>
        ))}
        <form className="desk-row" onSubmit={e => { e.preventDefault(); change({ month, ...form }) }}>
          <label className="desk-field">What for<input className="desk-input" placeholder="Salary, tools, bought leads" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} /></label>
          <label className="desk-field">US dollars<input className="desk-input" type="number" min={0} step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
          <button type="submit" className="desk-btn">Add cost</button>
        </form>
        {message && <div className="desk-error" role="alert">{message}</div>}
      </section>

      </>}

      {user.role === 'admin' && people.length > 0 && (
        <section className="desk-card desk-scroll">
          <h2>By person</h2>
          <table className="desk-table">
            <thead><tr><th>Person</th><th>Calls</th><th>Talk time</th><th>Call cost</th></tr></thead>
            <tbody>{people.map(p => <tr key={p.by}><td>{nameOf(p.by)}</td><td>{p.calls}</td><td>{length(p.talk)}</td><td>{money(p.cost)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="desk-card desk-scroll">
        <h2>Recordings</h2>
        {!r.made.length ? <p className="desk-muted">No recorded calls this month.</p> : (
          <table className="desk-table">
            <thead><tr><th>When</th><th>Who called</th><th>Lead</th><th>Length</th><th>Recording</th><th>Score</th></tr></thead>
            <tbody>{r.made.map(c => (
              <tr key={c.id}>
                <td>{showTime(c.created_at, now)}</td><td>{nameOf(c.by)}</td>
                <td>{c.contact_id ? <Link href={`/desk/leads/${c.contact_id}`}>{c.name ?? 'Lead'}</Link> : '—'}</td>
                <td>{length(c.duration_s)}</td>
                <td>{!c.recording_sid ? <span className="desk-muted">{c.status ?? '—'}</span> : playing === c.id ? <audio controls autoPlay src={`/api/desk/calls/${c.id}`} /> : <button type="button" className="desk-btn" onClick={() => setPlaying(c.id)}>Play</button>}</td>
                <td>{c.recording_sid ? <ScoreCall callId={c.id} scored={scored[c.id]} /> : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </DeskShell>
  )
}
