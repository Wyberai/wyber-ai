'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { send } from '@/components/desk/DeskShell'
import { STAGE_LABEL, type Stage } from '@/lib/crm/stages'

export interface BulkLead { id: string; name: string; company: string | null; stage: Stage; source: string }

export default function BulkAdd({ leads, sequences }: { leads: BulkLead[]; sequences: { id: string; name: string }[] }) {
  const router = useRouter()
  const [stage, setStage] = useState<Stage | ''>('new')
  const [source, setSource] = useState('')
  const [sequence, setSequence] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const match = leads.filter(l => (!stage || l.stage === stage) && (!source || l.source === source))
  const stages = [...new Set(leads.map(l => l.stage))]
  const sources = [...new Set(leads.map(l => l.source))]

  async function add() {
    setBusy(true)
    let added = 0, skipped = 0
    // In small batches, so a long list cannot run past the server's time limit.
    for (let i = 0; i < match.length; i += 100) {
      const r = await send<{ added: number; skipped: number }>('POST', '/api/desk/sequences', { action: 'bulk', sequenceId: sequence, leadIds: match.slice(i, i + 100).map(l => l.id) })
      if (r.error) { setMessage(r.error); setBusy(false); return }
      added += r.added; skipped += r.skipped
      setMessage(`${added} added so far…`)
    }
    setBusy(false); setMessage(`${added} added. ${skipped} left as they were (already in a sequence, or not to be contacted).`)
    router.refresh()
  }

  return (
    <section className="desk-card desk-col">
      <h2>Add many leads</h2>
      <div className="desk-row">
        <select className="desk-input" style={{ width: 'auto' }} aria-label="Stage" value={stage} onChange={e => setStage(e.target.value as Stage | '')}>
          <option value="">Every open stage</option>{stages.map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
        <select className="desk-input" style={{ width: 'auto' }} aria-label="Source" value={source} onChange={e => setSource(e.target.value)}>
          <option value="">Every source</option>{sources.map(s => <option key={s}>{s}</option>)}
        </select>
        <select className="desk-input" style={{ width: 'auto' }} aria-label="Sequence" value={sequence} onChange={e => setSequence(e.target.value)}>
          <option value="">Choose a sequence</option>{sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" className="desk-btn" data-main="true" disabled={busy || !sequence || !match.length} onClick={add}>{busy ? 'Adding…' : `Add ${match.length} leads`}</button>
      </div>
      {!sequences.length && <p className="desk-muted">Switch a sequence on first.</p>}
      {message && <p role="status" style={{ margin: 0 }}>{message}</p>}
    </section>
  )
}
