'use client'
import Link from 'next/link'
import { useState } from 'react'
import { send } from '@/components/desk/DeskShell'
import { whatsappLink } from '@/lib/desk/speed'
import type { DraftRow } from '@/lib/desk/agent'

export type DraftView = DraftRow & { lead: { name: string; company: string | null; email: string | null; phone: string | null } }

/** One draft to read, change and approve. */
export default function DraftCard({ draft, linkLead = true }: { draft: DraftView; linkLead?: boolean }) {
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const wa = whatsappLink(draft.lead.phone, draft.whatsapp)

  async function act(action: 'send' | 'whatsapp' | 'dismiss') {
    setBusy(true); setError('')
    const r = await send<{ message: string }>('POST', `/api/desk/drafts/${draft.id}`, { action, subject, body })
    setBusy(false)
    if (r.error) return setError(r.error)
    setDone(r.message)
  }

  return (
    <article className="desk-card desk-col">
      <div>
        <h2 style={{ margin: 0 }}>{linkLead ? <Link href={`/desk/leads/${draft.contact_id}`}>{draft.lead.name}</Link> : 'Drafted for you'}</h2>
        <p className="desk-muted">{[linkLead ? draft.lead.company : null, draft.why].filter(Boolean).join(' · ')}</p>
      </div>
      {draft.their_words && <div className="desk-note"><strong>They wrote:</strong> {draft.their_words}</div>}
      {done ? <div className="desk-note" role="status">{done}</div> : <>
        {draft.warning && <div className="desk-error" role="alert">{draft.warning}</div>}
        {draft.reply_id ? <p className="desk-muted">Answers in the same email thread.</p>
          : <label className="desk-field">Subject<input className="desk-input" value={subject} onChange={e => setSubject(e.target.value)} /></label>}
        <label className="desk-field">Email to {draft.lead.email ?? 'nobody: no address'}
          <textarea className="desk-input" rows={8} value={body} onChange={e => setBody(e.target.value)} />
        </label>
        {error && <div className="desk-error" role="alert">{error}</div>}
        <div className="desk-row">
          <button type="button" className="desk-btn" data-main="true" disabled={busy || !draft.lead.email} onClick={() => act('send')}>{busy ? 'Working…' : 'Approve and send'}</button>
          {wa && <a className="desk-btn" href={wa} target="_blank" rel="noreferrer" onClick={() => act('whatsapp')}>Open in WhatsApp</a>}
          <button type="button" className="desk-btn" disabled={busy} onClick={() => act('dismiss')}>Dismiss</button>
        </div>
      </>}
    </article>
  )
}
