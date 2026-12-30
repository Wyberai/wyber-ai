'use client'
import Link from 'next/link'
import { useState } from 'react'
import { DeskShell, send } from '@/components/desk/DeskShell'
import { doNotCall, SDR_STAGES, seesAll, type DeskLead, type DeskUser } from '@/lib/desk/rules'
import { STAGE_LABEL, STAGES, type Stage } from '@/lib/crm/stages'

const PER_COLUMN = 50
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

export default function PipelineClient({ user, leads: first, loadError }: { user: DeskUser; leads: DeskLead[]; loadError: string | null }) {
  const [leads, setLeads] = useState(first)
  const [owner, setOwner] = useState('')
  const [q, setQ] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const owners = [...new Set(first.map(l => l.owner_email).filter((o): o is string => !!o))].sort()
  const needle = q.trim().toLowerCase()
  const shown = leads.filter(l => (!owner || l.owner_email === owner) && (!needle || `${l.name} ${l.company ?? ''}`.toLowerCase().includes(needle)))

  async function change(lead: DeskLead, body: { stage?: Stage; value_usd?: number }) {
    setBusy(lead.id); setError('')
    const r = await send<{ lead: DeskLead }>('POST', `/api/desk/leads/${lead.id}/stage`, body)
    setBusy('')
    if (r.error) return setError(`${lead.name}: ${r.error}`)
    setLeads(all => all.map(l => (l.id === lead.id ? r.lead : l)))
  }

  return (
    <DeskShell user={user} active="pipeline" eyebrow={user.role === 'sdr' ? 'Your leads' : 'Everyone’s leads'} title="Pipeline"
      actions={<>
        <input className="desk-input" style={{ width: 200 }} aria-label="Search" placeholder="Search name or company" value={q} onChange={e => setQ(e.target.value)} />
        {seesAll(user) && <select className="desk-input" style={{ width: 'auto' }} aria-label="Owner" value={owner} onChange={e => setOwner(e.target.value)}>
          <option value="">Everyone</option>
          {owners.map(o => <option key={o}>{o}</option>)}
        </select>}
      </>}>
      {loadError && <div className="desk-error" role="alert">The pipeline could not be loaded: {loadError}</div>}
      {error && <div className="desk-error" role="alert">{error}</div>}
      <div className="desk-board">
        {STAGES.map(stage => {
          const inStage = shown.filter(l => l.stage === stage)
          const value = inStage.reduce((n, l) => n + Number(l.value_usd || 0), 0)
          return (
            <section key={stage} className="desk-stagecol" aria-label={STAGE_LABEL[stage]}>
              <div><strong>{STAGE_LABEL[stage]}</strong> <span className="desk-sub">{inStage.length}{value ? ` · ${money(value)}` : ''}</span></div>
              {inStage.slice(0, PER_COLUMN).map(l => {
                const fixed = user.role === 'sdr' && !SDR_STAGES.includes(l.stage)
                return (
                  <article key={l.id} className="desk-event desk-col">
                    <div><Link href={`/desk/leads/${l.id}`}><strong>{l.name}</strong></Link><div className="desk-sub">{l.company}</div></div>
                    {doNotCall(l) && <span className="desk-chip" data-tone="bad">Do not call</span>}
                    <select className="desk-input" aria-label={`Stage of ${l.name}`} value={l.stage} disabled={fixed || busy === l.id} onChange={e => change(l, { stage: e.target.value as Stage })}>
                      {(fixed ? [l.stage] : user.role === 'sdr' ? SDR_STAGES : STAGES).map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                    </select>
                    {seesAll(user) && ['meeting_booked', 'met', 'proposal', 'won'].includes(l.stage) && (
                      <label className="desk-field">Deal value, $
                        <input key={l.value_usd} className="desk-input" inputMode="numeric" defaultValue={Number(l.value_usd) || ''} disabled={busy === l.id}
                          onBlur={e => { const v = Number(e.target.value.replace(/[^\d]/g, '')); if (v !== Number(l.value_usd || 0)) change(l, { value_usd: v }) }} />
                      </label>
                    )}
                  </article>
                )
              })}
              {inStage.length > PER_COLUMN && <p className="desk-muted">{inStage.length - PER_COLUMN} more. Search to find them.</p>}
            </section>
          )
        })}
      </div>
    </DeskShell>
  )
}
