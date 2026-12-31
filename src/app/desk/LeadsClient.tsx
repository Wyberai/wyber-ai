'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LATE_AFTER_MIN, minutesBetween, showWait, waiting } from '@/lib/desk/speed'
import { DeskShell, send, showTime, useNow } from '@/components/desk/DeskShell'
import { doNotCall, isAppUser, type DeskLead, type DeskUser } from '@/lib/desk/rules'
import { STAGE_LABEL, STAGES, type Stage } from '@/lib/crm/stages'

type View = 'due' | 'overdue' | 'new' | 'all'
export interface LeadRow extends DeskLead { tries: number }

export const stageTone = (s: Stage) => (s === 'meeting_booked' || s === 'won' ? 'ok' : s === 'proposal' ? 'warn' : s === 'contacted' || s === 'replied' || s === 'met' ? 'info' : s === 'lost' ? 'bad' : undefined)

export default function LeadsClient({ user, leads, loadError }: { user: DeskUser; leads: LeadRow[]; loadError: string | null }) {
  const now = useNow()
  const [q, setQ] = useState('')
  const [view, setView] = useState<View>('all')
  const [appUsers, setAppUsers] = useState(false)
  const [stage, setStage] = useState<'' | Stage>('')
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', company: '', phone: '', email: '', need: '' })
  const [asked, setAsked] = useState(false)
  const router = useRouter()
  // New enquiries must show up without anyone pressing reload.
  useEffect(() => { const t = setInterval(() => router.refresh(), 30_000); return () => clearInterval(t) }, [router])
  const queue = waiting(leads.filter(l => !doNotCall(l)))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const open = (l: LeadRow) => !['won', 'lost'].includes(l.stage) && !doNotCall(l)
  const startOfDay = now ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() : 0
  const endOfDay = startOfDay + 86_400_000
  const at = (l: LeadRow) => (l.next_action_at ? new Date(l.next_action_at).getTime() : null)
  const inView: Record<View, (l: LeadRow) => boolean> = {
    due: l => open(l) && at(l) !== null && at(l)! < endOfDay,
    overdue: l => open(l) && at(l) !== null && !!now && at(l)! < now.getTime(),
    new: l => open(l) && l.tries === 0,
    all: () => true,
  }
  const group = leads.filter(l => isAppUser(l) === appUsers)
  const needle = q.trim().toLowerCase()
  const shown = group
    .filter(l => inView[view](l) && (!stage || l.stage === stage) && (!needle || [l.name, l.company, l.phone, l.email, l.need].some(v => (v ?? '').toLowerCase().includes(needle))))
    .sort((a, b) => (at(a) ?? Infinity) - (at(b) ?? Infinity))

  async function add(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await send<{ lead: DeskLead }>('POST', '/api/desk/leads', { ...form, asked })
    if (r.error) { setError(r.error); setBusy(false); return }
    window.location.href = `/desk/leads/${r.lead.id}`
  }

  const count = (v: View) => (now ? group.filter(inView[v]).length : 0)
  const views: [View, string][] = [['all', 'All'], ['due', 'Due today'], ['overdue', 'Overdue'], ['new', 'Never called']]

  return (
    <DeskShell user={user} active="leads" eyebrow={user.role === 'sdr' ? `${user.name} · assigned to you` : 'Everyone’s leads'} title={user.role === 'sdr' ? 'My leads' : 'Leads'}
      actions={<button type="button" className="desk-btn" data-main="true" onClick={() => setAdding(a => !a)} aria-expanded={adding}>Add lead</button>}>
      {loadError && <div className="desk-error" role="alert">Leads could not be loaded: {loadError}. If this is the first run, apply the migration <code>20261229000000_sales_desk.sql</code>.</div>}

      {adding && (
        <form className="desk-card desk-col" onSubmit={add}>
          <h2>New lead</h2>
          <div className="desk-two">
            {([['name', 'Name'], ['company', 'Company'], ['phone', 'Phone'], ['email', 'Email'], ['need', 'What they want built']] as const).map(([k, label]) => (
              <label key={k} className="desk-field">{label}<input className="desk-input" required={k === 'name'} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>
            ))}
          </div>
          <label className="desk-check"><input type="checkbox" checked={asked} onChange={e => setAsked(e.target.checked)} />They got in touch and want to know more (emails them the details now)</label>
          {error && <div className="desk-error" role="alert">{error}</div>}
          <div className="desk-row"><button type="submit" className="desk-btn" data-main="true" disabled={busy}>{busy ? 'Saving…' : 'Save lead'}</button></div>
        </form>
      )}

      {queue.length > 0 && (
        <section className="desk-card desk-col">
          <h2>Waiting for you · {queue.length}</h2>
          <div className="desk-scroll">
            <table className="desk-table">
              <thead><tr><th>Lead</th><th>What happened</th><th>Waiting</th>{user.role !== 'sdr' && <th>Owner</th>}</tr></thead>
              <tbody>
                {queue.slice(0, 20).map(l => {
                  const min = now ? minutesBetween(l.enquired_at!, now) : null
                  return (
                    <tr key={l.id}>
                      <td><Link href={`/desk/leads/${l.id}`}>{l.name}</Link><div className="desk-sub">{l.company}</div></td>
                      <td>{l.enquiry}</td>
                      <td>{min !== null && <span className="desk-chip" data-tone={min >= LATE_AFTER_MIN ? 'bad' : 'warn'}>{showWait(min)}</span>}</td>
                      {user.role !== 'sdr' && <td className="desk-sub">{l.owner_email ?? 'Nobody'}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="desk-stats">
        {views.map(([v, label]) => <div key={v} className="desk-card desk-stat"><span className="desk-eyebrow">{label}</span><b>{v === 'all' ? group.length : count(v)}</b></div>)}
      </div>

      <section className="desk-card desk-col">
        {leads.some(isAppUser) && (
          <div className="desk-col">
            <div className="desk-row">
              <button type="button" className="desk-btn" aria-pressed={!appUsers} onClick={() => setAppUsers(false)}>Sales leads · {leads.filter(x => !isAppUser(x)).length}</button>
              <button type="button" className="desk-btn" aria-pressed={appUsers} onClick={() => setAppUsers(true)}>App users · {leads.filter(isAppUser).length}</button>
            </div>
            {appUsers && <p className="desk-muted">They signed up to use the app and have not asked for anything to be built, so they are left out of call lists, sequences and bulk email. Moving one on from New makes them a sales lead.</p>}
          </div>
        )}
        <div className="desk-row">
          <input className="desk-input" style={{ flex: '1 1 240px', width: 'auto' }} aria-label="Search leads" placeholder="Search name, company, phone or need" value={q} onChange={e => setQ(e.target.value)} />
          {views.map(([v, label]) => <button key={v} type="button" className="desk-btn" aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>)}
          <select className="desk-input" style={{ width: 'auto' }} aria-label="Stage" value={stage} onChange={e => setStage(e.target.value as '' | Stage)}>
            <option value="">Any stage</option>
            {STAGES.map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
        </div>
        {shown.length === 0 ? (
          <p className="desk-muted">{leads.length === 0 ? (user.role === 'sdr' ? 'No leads are assigned to you yet. Your team lead assigns them.' : 'No leads yet. Import them in the CRM, then assign them.') : 'Nothing matches.'}</p>
        ) : (
          <div className="desk-scroll">
            <table className="desk-table">
              <thead><tr><th>Lead</th><th>What they need</th><th>Stage</th><th>Last touch</th><th>Next action</th><th>Due</th><th>Calls</th>{user.role !== 'sdr' && <th>Owner</th>}</tr></thead>
              <tbody>
                {shown.slice(0, 300).map(l => (
                  <tr key={l.id}>
                    <td><Link href={`/desk/leads/${l.id}`}>{l.name}</Link><div className="desk-sub">{[l.company, l.country].filter(Boolean).join(' · ')}</div></td>
                    <td>{l.need ?? <span className="desk-sub">Not known yet</span>}</td>
                    <td>{doNotCall(l) ? <span className="desk-chip" data-tone="bad">Do not call</span> : <span className="desk-chip" data-tone={stageTone(l.stage)}>{STAGE_LABEL[l.stage]}</span>}</td>
                    <td>{showTime(l.last_touch_at, now) || (l.last_touch_at ? '' : 'Never')}</td>
                    <td>{l.next_action ?? ''}</td>
                    <td>{inView.overdue(l) ? <span className="desk-chip" data-tone="bad">{showTime(l.next_action_at, now)}</span> : showTime(l.next_action_at, now)}</td>
                    <td>{l.tries}</td>
                    {user.role !== 'sdr' && <td className="desk-sub">{l.owner_email ?? 'Nobody'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {shown.length > 300 && <p className="desk-muted">Showing the first 300 of {shown.length}. Search to narrow it.</p>}
      </section>
    </DeskShell>
  )
}
