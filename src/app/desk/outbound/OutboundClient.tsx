'use client'
import { useState } from 'react'
import { DeskShell, send } from '@/components/desk/DeskShell'
import type { DeskUser } from '@/lib/desk/rules'
import type { Mode, Step } from '@/lib/desk/plays'

export interface PlayView { key: string; label: string; when: string; mode: Mode; steps: Step[]; whatsapp: string }
export interface Status { switchedOn: boolean; key: boolean; mailbox: string | null; sentToday: number; dailyLimit: number; problem: string | null; testOnly?: boolean }
const MODE: Record<Mode, string> = { off: 'Off', ask: 'Offer it, SDR sends', auto: 'Send by itself' }

function Editor({ play }: { play: PlayView }) {
  const [p, setP] = useState(play)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  async function save(body: Record<string, unknown>, done: string) {
    setBusy(true); setMsg(null)
    const r = await send<object>('POST', '/api/desk/plays', { key: p.key, ...body })
    setBusy(false); setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: done })
  }
  const setStep = (i: number, patch: Partial<Step>) => setP({ ...p, steps: p.steps.map((s, n) => (n === i ? { ...s, ...patch } : s)) })
  return (
    <section className="desk-card desk-col">
      <div className="desk-row" style={{ justifyContent: 'space-between' }}>
        <div><h2 style={{ margin: 0 }}>{p.label}</h2><p className="desk-muted">{p.when}</p></div>
        <select className="desk-input" style={{ width: 'auto' }} aria-label={`Sending of ${p.label}`} value={p.mode} disabled={busy}
          onChange={e => { const mode = e.target.value as Mode; setP({ ...p, mode }); save({ mode }, `Now: ${MODE[mode]}`) }}>
          {(Object.keys(MODE) as Mode[]).map(m => <option key={m} value={m}>{MODE[m]}</option>)}
        </select>
      </div>
      <details>
        <summary style={{ cursor: 'pointer', minHeight: 32, fontWeight: 600 }}>{p.steps.length === 1 ? '1 email' : `${p.steps.length} emails`}: {p.steps[0].subject}</summary>
        <div className="desk-col" style={{ marginTop: 12 }}>
          {p.steps.map((s, i) => (
            <div key={i} className="desk-event desk-col">
              <div className="desk-two">
                <label className="desk-field">{i === 0 ? 'Days after it starts' : 'Days after the one before'}<input className="desk-input" inputMode="numeric" value={s.delay_days} onChange={e => setStep(i, { delay_days: Number(e.target.value.replace(/\D/g, '')) })} /></label>
                <label className="desk-field">Subject<input className="desk-input" value={s.subject} onChange={e => setStep(i, { subject: e.target.value })} /></label>
              </div>
              <label className="desk-field">Words<textarea className="desk-input" rows={8} value={s.body} onChange={e => setStep(i, { body: e.target.value })} /></label>
            </div>
          ))}
          <label className="desk-field">WhatsApp message<textarea className="desk-input" rows={3} value={p.whatsapp} onChange={e => setP({ ...p, whatsapp: e.target.value })} /></label>
          <p className="desk-muted">{'{{first_name}}, {{company}}, {{sdr_name}}, {{meeting_time}} and {{icebreaker}} are filled in for each lead. The unsubscribe line is added for you.'}</p>
          <button type="button" className="desk-btn" data-main="true" disabled={busy} onClick={() => save({ steps: p.steps, whatsapp: p.whatsapp }, 'Saved. Leads who start from now get the new words.')}>Save</button>
        </div>
      </details>
      {msg && <div className={msg.ok ? 'desk-note' : 'desk-error'} role="status">{msg.text}</div>}
    </section>
  )
}

export default function OutboundClient({ user, status, plays, loadError, bulk }: { user: DeskUser; status: Status; plays: PlayView[]; loadError: string | null; bulk?: React.ReactNode }) {
  const [msg, setMsg] = useState('')
  async function replies() {
    setMsg('Checking…')
    const r = await send<{ matched: number }>('POST', '/api/desk/replies', {})
    setMsg(r.error ?? `${r.matched} new ${r.matched === 1 ? 'reply' : 'replies'} added to leads`)
  }
  const checks: [string, boolean][] = [[status.key ? 'Continuum key' : 'No Continuum key', status.key], [status.mailbox ? `Mailbox: ${status.mailbox} (${status.sentToday} of ${status.dailyLimit} today)` : 'No sending mailbox', !!status.mailbox], [status.switchedOn ? 'Sending switched on' : 'Sending is off', status.switchedOn]]
  return (
    <DeskShell user={user} active="outbound" eyebrow="Team lead" title="Outbound emails" actions={<button type="button" className="desk-btn" onClick={replies}>Check for replies</button>}>
      {loadError && <div className="desk-error" role="alert">Could not load: {loadError}. Apply the migration <code>20261229000001_sales_outbound.sql</code>.</div>}
      {msg && <div className="desk-note" role="status">{msg}</div>}
      <section className="desk-card desk-col">
        <div className="desk-row">{checks.map(([label, ok]) => <span key={label} className="desk-chip" data-tone={ok ? 'ok' : 'warn'}>{ok ? '✓ ' : ''}{label}</span>)}</div>
        <p className="desk-muted">{status.problem ?? 'Ready. Emails go out Monday to Friday in sending hours, and stop when the person replies.'}</p>
      </section>
      {status.testOnly && <div className="desk-note" role="status">Test mode is on: only our test addresses get email. Remove DESK_TEST_ONLY in Vercel to go live.</div>}
      {bulk}
      {plays.map(p => <Editor key={p.key} play={p} />)}
      <p className="desk-muted">Asking not to be called sends nothing: it blocks the address everywhere.</p>
    </DeskShell>
  )
}
