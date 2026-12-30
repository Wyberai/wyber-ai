'use client'
import { useState } from 'react'
import { DeskShell, useNow } from '@/components/desk/DeskShell'
import { numbers, type WorkRow } from '@/lib/desk/work'
import type { DeskUser } from '@/lib/desk/rules'
import { responseStats, showWait } from '@/lib/desk/speed'
import { STAGE_LABEL, STAGES, type Stage } from '@/lib/crm/stages'

export interface LeadSummary { owner_email: string | null; stage: Stage; value_usd: number; next_action_at: string | null; enquired_at: string | null; answered_at: string | null }
const RANGES = [['Today', 0], ['7 days', 6], ['30 days', 29]] as const
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

export default function ReportsClient({ user, team, rows, leads, loadError }: { user: DeskUser; team: { email: string; name: string }[]; rows: WorkRow[]; leads: LeadSummary[]; loadError: string | null }) {
  const now = useNow()
  const [back, setBack] = useState<number>(0)
  // "Today" starts at midnight where the reader is.
  const from = now ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - back) : null
  const people = from ? numbers(rows, team.map(m => m.email), from) : []
  const sum = (k: 'calls' | 'connected' | 'minutes' | 'meetings') => people.reduce((n, p) => n + p[k], 0)
  const open = (l: LeadSummary) => !['won', 'lost', 'nurture'].includes(l.stage)
  const nameOf = (email: string) => team.find(m => m.email === email)?.name ?? email

  return (
    <DeskShell user={user} active="reports" eyebrow="Team lead" title="Reports"
      actions={RANGES.map(([label, days]) => <button key={label} type="button" className="desk-btn" aria-pressed={back === days} onClick={() => setBack(days)}>{label}</button>)}>
      {loadError && <div className="desk-error" role="alert">The numbers could not be loaded: {loadError}</div>}
      <div className="desk-stats">
        {([['Calls', sum('calls')], ['Connected', sum('connected')], ['Talk minutes', sum('minutes')], ['Meetings booked', sum('meetings')]] as const).map(([label, v]) => (
          <div key={label} className="desk-card desk-stat"><span className="desk-eyebrow">{label}</span><b>{v}</b></div>
        ))}
      </div>
      {now && (() => {
        const s = responseStats(leads, now)
        return (
          <section className="desk-card">
            <h2>Speed to lead, last 7 days</h2>
            <p style={{ margin: 0 }}>{s.enquiries} {s.enquiries === 1 ? 'enquiry' : 'enquiries'} · typical first answer {s.medianMin === null ? 'not measured yet' : showWait(s.medianMin)} · {s.waiting} waiting now</p>
          </section>
        )
      })()}
      <section className="desk-card">
        <h2>By person</h2>
        {people.length === 0 ? <p className="desk-muted">{now ? 'Nobody on the team yet.' : 'Loading…'}</p> : (
          <div className="desk-scroll"><table className="desk-table">
            <thead><tr><th>Person</th><th>Calls</th><th>People called</th><th>Connected</th><th>Connect rate</th><th>Talk minutes</th><th>Meetings</th><th>Open leads</th><th>Overdue</th></tr></thead>
            <tbody>{people.map(p => {
              const theirs = leads.filter(l => l.owner_email === p.email && open(l))
              return (
                <tr key={p.email}>
                  <td>{nameOf(p.email)}</td><td>{p.calls}</td><td>{p.people}</td><td>{p.connected}</td><td>{p.connectRate}%</td><td>{p.minutes}</td><td>{p.meetings}</td>
                  <td>{theirs.length}</td><td>{theirs.filter(l => l.next_action_at && now && new Date(l.next_action_at) < now).length}</td>
                </tr>
              )
            })}</tbody>
          </table></div>
        )}
      </section>
      <section className="desk-card">
        <h2>Pipeline now</h2>
        <div className="desk-scroll"><table className="desk-table">
          <thead><tr><th>Stage</th><th>Leads</th><th>Deal value</th></tr></thead>
          <tbody>{STAGES.map(s => {
            const inStage = leads.filter(l => l.stage === s)
            return <tr key={s}><td>{STAGE_LABEL[s]}</td><td>{inStage.length}</td><td>{money(inStage.reduce((n, l) => n + Number(l.value_usd || 0), 0))}</td></tr>
          })}</tbody>
        </table></div>
      </section>
    </DeskShell>
  )
}
