'use client'
import { useState } from 'react'
import { DeskShell, send } from '@/components/desk/DeskShell'
import type { DeskUser } from '@/lib/desk/rules'
import { STAGE_LABEL, type Stage } from '@/lib/crm/stages'

export interface Member { email: string; name: string; role: 'sdr' | 'lead'; active: boolean; away?: boolean; timezone?: string | null; work_start?: number | null; work_end?: number | null; phone?: string | null }
const ZONES = [['', 'Any time'], ['Asia/Dubai', 'Dubai'], ['Asia/Kolkata', 'India'], ['America/New_York', 'US Eastern']] as const
export interface AssignRow { id: string; name: string; company: string | null; country: string | null; source: string; stage: Stage; owner_email: string | null }

function Hours({ m, busy, save }: { m: Member; busy: boolean; save: (body: Partial<Member>) => void }) {
  const [zone, setZone] = useState(m.timezone ?? '')
  const [phone, setPhone] = useState(m.phone ?? '')
  const [start, setStart] = useState(m.work_start ?? 9)
  const [end, setEnd] = useState(m.work_end ?? 18)
  const hour = (label: string, value: number, set: (n: number) => void) => (
    <input className="desk-input" style={{ width: 56 }} inputMode="numeric" aria-label={`${label} for ${m.name}`} value={value} onChange={e => set(Number(e.target.value.replace(/\D/g, '').slice(0, 2)))} />
  )
  return (
    <div className="desk-row">
      <select className="desk-input" style={{ width: 'auto' }} aria-label={`Time zone of ${m.name}`} value={zone} onChange={e => setZone(e.target.value)}>
        {ZONES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {zone && <>{hour('Start hour', start, setStart)} to {hour('End hour', end, setEnd)}</>}
      <button type="button" className="desk-btn" disabled={busy} onClick={() => save({ timezone: zone, work_start: start, work_end: end })}>Save</button>
      <input className="desk-input" style={{ width: 150 }} inputMode="tel" placeholder="+91 mobile" title="Rung for India calls and when a lead calls back" aria-label={`Indian mobile of ${m.name}`} value={phone} onChange={e => setPhone(e.target.value)} />
      <button type="button" className="desk-btn" disabled={busy} onClick={() => save({ phone })}>Save number</button>
      <button type="button" className="desk-btn" disabled={busy} onClick={() => save({ away: !m.away })}>{m.away ? 'Back from leave' : 'On leave'}</button>
    </div>
  )
}

export default function TeamClient({ user, team, leads, loadError }: { user: DeskUser; team: Member[]; leads: AssignRow[]; loadError: string | null }) {
  const [form, setForm] = useState({ name: '', email: '', role: 'sdr' })
  const [showOwner, setShowOwner] = useState('')
  const [source, setSource] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [to, setTo] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const active = team.filter(m => m.active)
  const sources = [...new Set(leads.map(l => l.source))].sort()
  const shown = leads.filter(l => (l.owner_email ?? '') === showOwner && (!source || l.source === source) && l.stage !== 'won' && l.stage !== 'lost').slice(0, 500)
  const chosen = picked.filter(id => shown.some(l => l.id === id))

  async function act(url: string, body: unknown) {
    setBusy(true); setError('')
    const r = await send<object>('POST', url, body)
    if (r.error) { setError(r.error); setBusy(false); return }
    window.location.reload()
  }

  return (
    <DeskShell user={user} active="team" eyebrow={user.role === 'admin' ? 'Admin' : 'Team lead'} title="Team and assignment">
      {loadError && <div className="desk-error" role="alert">Could not load: {loadError}. If this is the first run, apply the migration <code>20261229000000_sales_desk.sql</code>.</div>}
      {error && <div className="desk-error" role="alert">{error}</div>}

      <section className="desk-card desk-col">
        <h2>Team</h2>
        {team.length === 0 ? <p className="desk-muted">Nobody added yet.</p> : (
          <div className="desk-scroll"><table className="desk-table">
            <thead><tr><th>Name</th><th>Work email</th><th>Role</th><th>Open leads</th>{user.role === 'admin' && <th>Hours</th>}<th>Access</th></tr></thead>
            <tbody>{team.map(m => (
              <tr key={m.email}>
                <td>{m.name}</td><td>{m.email}</td><td>{m.role === 'lead' ? 'Team lead' : 'SDR'}</td>
                <td>{leads.filter(l => l.owner_email === m.email && l.stage !== 'won' && l.stage !== 'lost').length}</td>
                {user.role === 'admin' && <td><Hours m={m} busy={busy} save={body => act('/api/desk/team', { ...m, ...body })} /></td>}
                <td>{user.role === 'admin'
                  ? <button type="button" className="desk-btn" disabled={busy} onClick={() => act('/api/desk/team', { ...m, active: !m.active })}>{m.active ? 'Switch off' : 'Switch on'}</button>
                  : m.active ? 'On' : 'Off'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {user.role === 'admin' && (
          <form className="desk-row" onSubmit={e => { e.preventDefault(); act('/api/desk/team', form) }}>
            <input className="desk-input" style={{ flex: '1 1 160px', width: 'auto' }} aria-label="Name" placeholder="Name" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            <input className="desk-input" style={{ flex: '1 1 220px', width: 'auto' }} aria-label="Work email" type="email" placeholder="Work email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            <select className="desk-input" style={{ width: 'auto' }} aria-label="Role" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option value="sdr">SDR</option><option value="lead">Team lead (sees every lead)</option></select>
            <button type="submit" className="desk-btn" data-main="true" disabled={busy}>Add to team</button>
          </form>
        )}
      </section>

      <section className="desk-card desk-col">
        <h2>Assign leads</h2>
        <div className="desk-row">
          <select className="desk-input" style={{ width: 'auto' }} aria-label="Show leads of" value={showOwner} onChange={e => { setShowOwner(e.target.value); setPicked([]) }}>
            <option value="">Not assigned</option>
            {team.map(m => <option key={m.email} value={m.email}>Assigned to {m.name}</option>)}
          </select>
          <select className="desk-input" style={{ width: 'auto' }} aria-label="Source" value={source} onChange={e => { setSource(e.target.value); setPicked([]) }}>
            <option value="">Any source</option>
            {sources.map(s => <option key={s}>{s}</option>)}
          </select>
          <button type="button" className="desk-btn" onClick={() => setPicked(shown.slice(0, 100).map(l => l.id))}>Select first 100</button>
          <select className="desk-input" style={{ width: 'auto' }} aria-label="Give to" value={to} onChange={e => setTo(e.target.value)}>
            <option value="">Nobody (take back)</option>
            {active.map(m => <option key={m.email} value={m.email}>{m.name}</option>)}
          </select>
          <button type="button" className="desk-btn" data-main="true" disabled={busy || !chosen.length} onClick={() => act('/api/desk/assign', { ids: chosen, owner: to })}>Assign {chosen.length || ''}</button>
        </div>
        {shown.length === 0 ? <p className="desk-muted">No open leads here.</p> : (
          <div className="desk-scroll"><table className="desk-table">
            <thead><tr><th>Pick</th><th>Lead</th><th>Country</th><th>Source</th><th>Stage</th></tr></thead>
            <tbody>{shown.map(l => (
              <tr key={l.id}>
                <td><input type="checkbox" aria-label={`Pick ${l.name}`} checked={picked.includes(l.id)} onChange={e => setPicked(p => e.target.checked ? [...p, l.id] : p.filter(i => i !== l.id))} style={{ width: 20, height: 20 }} /></td>
                <td>{l.name}<div className="desk-sub">{l.company}</div></td><td>{l.country}</td><td>{l.source}</td><td>{STAGE_LABEL[l.stage]}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </DeskShell>
  )
}
