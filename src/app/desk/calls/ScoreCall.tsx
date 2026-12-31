'use client'
import { useState } from 'react'
import { send } from '@/components/desk/DeskShell'
import { CRITERIA, type Scores } from '@/lib/desk/training'

export default function ScoreCall({ callId, scored }: { callId: string; scored?: number }) {
  const [open, setOpen] = useState(false)
  const [scores, setScores] = useState<Scores>({})
  const [comment, setComment] = useState('')
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(scored)
  async function save() {
    const r = await send('POST', '/api/desk/training', { action: 'score', callId, scores, comment })
    if (r.error) return setMessage(r.error)
    setSaved(Math.round((Object.values(scores).reduce((a, b) => a + b, 0) / CRITERIA.length) * 10) / 10); setOpen(false)
  }
  if (!open) return <button type="button" className="desk-btn" onClick={() => setOpen(true)}>{saved ? `${saved} of 5` : 'Score'}</button>
  return (
    <div className="desk-col">
      {CRITERIA.map(c => (
        <label key={c.key} className="desk-field">{c.label}
          <select className="desk-input" value={scores[c.key] ?? ''} onChange={e => setScores({ ...scores, [c.key]: Number(e.target.value) })}>
            <option value="">—</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      ))}
      <label className="desk-field">What to do differently<textarea className="desk-input" rows={2} value={comment} onChange={e => setComment(e.target.value)} /></label>
      <div className="desk-row"><button type="button" className="desk-btn" data-main="true" onClick={save}>Save score</button><button type="button" className="desk-btn" onClick={() => setOpen(false)}>Cancel</button></div>
      {message && <span className="desk-error" role="alert">{message}</span>}
    </div>
  )
}
