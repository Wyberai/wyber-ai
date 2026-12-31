'use client'
import { useState } from 'react'
import { send } from '@/components/desk/DeskShell'

export interface Running { name: string; step: number; steps: number; note: string | null }

export default function SequencePicker({ leadId, options, running: first }: { leadId: string; options: { id: string; name: string }[]; running: Running | null }) {
  const [running, setRunning] = useState(first)
  const [pick, setPick] = useState('')
  const [error, setError] = useState('')
  async function add() {
    const r = await send('POST', '/api/desk/sequences', { action: 'enroll', leadId, sequenceId: pick })
    if (r.error) return setError(r.error)
    setError(''); setRunning({ name: options.find(o => o.id === pick)!.name, step: 0, steps: 0, note: null })
  }
  async function stop() {
    const r = await send('POST', '/api/desk/sequences', { action: 'stop', leadId })
    if (r.error) return setError(r.error)
    setRunning(null)
  }
  if (!running && !options.length) return null
  return (
    <section className="desk-card desk-col">
      <h2>Sequence</h2>
      {running ? (
        <div className="desk-row" style={{ justifyContent: 'space-between' }}>
          <span>{running.name}{running.steps ? ` · step ${running.step + 1} of ${running.steps}` : ''}{running.note && <><br /><span className="desk-muted">{running.note}</span></>}</span>
          <button type="button" className="desk-btn" onClick={stop}>Stop</button>
        </div>
      ) : (
        <div className="desk-row">
          <select className="desk-input" aria-label="Sequence" value={pick} onChange={e => setPick(e.target.value)}>
            <option value="">Choose a sequence</option>
            {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button type="button" className="desk-btn" disabled={!pick} onClick={add}>Add to sequence</button>
        </div>
      )}
      {error && <div className="desk-error" role="alert">{error}</div>}
    </section>
  )
}
