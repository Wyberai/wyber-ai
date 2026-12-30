'use client'
import { useState } from 'react'
import { send } from '@/components/desk/DeskShell'

export default function BulkSend({ eligible, batch, ready }: { eligible: number; batch: number; ready: boolean }) {
  const [left, setLeft] = useState(eligible)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const next = Math.min(batch, left)

  async function go() {
    setBusy(true); setSure(false); setMsg('Queuing… this can take a few minutes.')
    const r = await send<{ queued: number; failed: number; left: number; problem: string | null }>('POST', '/api/desk/send-bulk', {})
    setBusy(false)
    if (r.error !== undefined) return setMsg(r.error)
    setLeft(r.left)
    setMsg(`${r.queued} queued${r.failed ? `, ${r.failed} not sent` : ''}.${r.problem ? ` ${r.problem}` : ''}`)
  }

  return (
    <section className="desk-card desk-col">
      <h2 style={{ margin: 0 }}>Email new leads</h2>
      <p className="desk-muted">{left} new {left === 1 ? 'lead has' : 'leads have'} an email address and no first-contact emails yet. Starts “New lead: first contact” for up to {batch} at a time, best first.</p>
      {sure
        ? <div className="desk-row">
            <button type="button" className="desk-btn" data-main="true" disabled={busy} onClick={go}>Yes, email {next} {next === 1 ? 'person' : 'people'}</button>
            <button type="button" className="desk-btn" onClick={() => setSure(false)}>Cancel</button>
          </div>
        : <button type="button" className="desk-btn" data-main="true" disabled={busy || !ready || !left} onClick={() => setSure(true)}>Email the next {next}</button>}
      {msg && <div className="desk-note" role="status">{msg}</div>}
    </section>
  )
}
