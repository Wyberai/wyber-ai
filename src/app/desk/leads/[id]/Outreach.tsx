'use client'
import { useState } from 'react'
import { send } from '@/components/desk/DeskShell'
import { fill, varsFor, type Play } from '@/lib/desk/plays'
import { doNotCall, type DeskActivity, type DeskLead } from '@/lib/desk/rules'

export type Offer = { play: string; label: string; sent: boolean; note: string } | null
export type PlayChoice = Pick<Play, 'key' | 'label' | 'whatsapp'> & { off: boolean }

/** Email, WhatsApp and research for one lead. */
export default function Outreach({ lead, sdr, plays, offer, onActivities, onLead }: {
  lead: DeskLead; sdr: string; plays: PlayChoice[]; offer: Offer; onActivities: (a: DeskActivity[]) => void; onLead: (l: DeskLead) => void
}) {
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const key = picked || (offer && !offer.sent ? offer.play : `stage_${lead.stage}`)
  const play = plays.find(p => p.key === key)
  const blocked = doNotCall(lead)
  const digits = (lead.phone ?? '').replace(/\D/g, '')
  const text = play?.whatsapp ? fill(play.whatsapp, varsFor(lead, sdr)) : ''

  async function call<T>(what: string, url: string, body: unknown, done: (r: T) => string) {
    setBusy(what); setMsg(null)
    const r = await send<T>('POST', url, body)
    setBusy('')
    setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: done(r) })
  }

  return (
    <section className="desk-card desk-col">
      <h2>Research</h2>
      {lead.research ? <>
        <p style={{ margin: 0 }}>{lead.research.summary}</p>
        {lead.research.ideas.length > 0 && <ul style={{ paddingLeft: 18, listStyle: 'disc', color: 'var(--app-text-2)' }}>{lead.research.ideas.map(i => <li key={i}>{i}</li>)}</ul>}
        {lead.research.icebreaker && <p className="desk-muted">Opening line in the first email: {lead.research.icebreaker}</p>}
      </> : <p className="desk-muted">Not researched yet.</p>}
      <button type="button" className="desk-btn" disabled={!!busy} onClick={() => call<{ lead: DeskLead }>('research', '/api/desk/research/brief', { leadId: lead.id }, r => { onLead(r.lead); return 'Research saved' })}>{busy === 'research' ? 'Reading their website…' : 'Research this company'}</button>

      <h2 style={{ marginTop: 6 }}>Email and WhatsApp</h2>
      {blocked ? <p className="desk-muted">This person asked not to be contacted.</p> : <>
        {offer && <div className="desk-note" role="status">{offer.sent ? offer.note : offer.note === 'Ready to send' ? `Ready to send: ${offer.label}` : `${offer.label}: ${offer.note}`}</div>}
        <label className="desk-field">Which message
          <select className="desk-input" value={key} onChange={e => setPicked(e.target.value)}>
            {plays.map(p => <option key={p.key} value={p.key}>{p.label}{p.off ? ' (email off)' : ''}</option>)}
          </select>
        </label>
        <div className="desk-row">
          <button type="button" className="desk-btn" data-main="true" disabled={!!busy || !lead.email || !play || play.off}
            onClick={() => call<{ message: string; activities: DeskActivity[] }>('send', '/api/desk/send', { leadId: lead.id, play: key }, r => { onActivities(r.activities); if (lead.enquired_at && !lead.answered_at) onLead({ ...lead, answered_at: new Date().toISOString() }); return r.message })}>{busy === 'send' ? 'Queuing…' : 'Send email'}</button>
          <button type="button" className="desk-btn" disabled={!!busy} onClick={() => call<{ message: string }>('stop', '/api/desk/send', { leadId: lead.id, stop: true }, r => r.message)}>Stop emails</button>
          {text && digits.length >= 11 && <a className="desk-btn" href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => call<{ activity: DeskActivity }>('wa', `/api/desk/leads/${lead.id}/touch`, {}, () => { if (lead.enquired_at && !lead.answered_at) onLead({ ...lead, answered_at: new Date().toISOString() }); return 'Noted in the history' })}>Open in WhatsApp</a>}
        </div>
        {!lead.email && <p className="desk-muted">Add an email address to send.</p>}
        {lead.email_status === 'invalid' && <p className="desk-muted">Continuum says this address does not exist.</p>}
      </>}
      {msg && <div className={msg.ok ? 'desk-note' : 'desk-error'} role="status">{msg.text}</div>}
    </section>
  )
}
