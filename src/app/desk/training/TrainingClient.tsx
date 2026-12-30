'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { DeskShell, send, useNow } from '@/components/desk/DeskShell'
import { average, CRITERIA, type Scores, type Script, type Targets } from '@/lib/desk/training'
import { numbers, type WorkRow } from '@/lib/desk/work'
import { seesAll, type DeskUser } from '@/lib/desk/rules'

export interface Score { call_id: string; sdr: string; scores: Scores; comment: string | null; created_at: string }

function Editable({ script, canEdit }: { script: Script; canEdit: boolean }) {
  const [words, setWords] = useState(script.body)
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState('')
  async function save() {
    const r = await send('POST', '/api/desk/training', { action: 'script', key: script.key, body: words })
    setMessage(r.error ?? ''); if (!r.error) setEditing(false)
  }
  return (
    <details>
      <summary><strong>{script.title}</strong></summary>
      {editing ? <textarea className="desk-input" rows={8} aria-label={script.title} value={words} onChange={e => setWords(e.target.value)} /> : <p style={{ whiteSpace: 'pre-wrap' }}>{words}</p>}
      {canEdit && <div className="desk-row">{editing ? <button type="button" className="desk-btn" onClick={save}>Save</button> : <button type="button" className="desk-btn" onClick={() => setEditing(true)}>Rewrite</button>}{message && <span role="alert">{message}</span>}</div>}
    </details>
  )
}

function Practice({ objections }: { objections: Script[] }) {
  const [at, setAt] = useState(0)
  const [answer, setAnswer] = useState('')
  const [shown, setShown] = useState(false)
  const o = objections[at % objections.length]
  async function mark(ok: boolean) {
    await send('POST', '/api/desk/training', { action: 'practice', objection: o.key, ok })
    setAt(at + 1); setAnswer(''); setShown(false)
  }
  return (
    <section className="desk-card desk-col">
      <h2>Practise</h2>
      <p style={{ margin: 0 }}>They say: <strong>“{o.title}”</strong></p>
      <label className="desk-field">Say your answer out loud, or type it<textarea className="desk-input" rows={3} value={answer} onChange={e => setAnswer(e.target.value)} /></label>
      {!shown ? <div className="desk-row"><button type="button" className="desk-btn" data-main="true" onClick={() => setShown(true)}>Show a good answer</button></div> : <>
        <p className="desk-note" style={{ whiteSpace: 'pre-wrap' }}>{o.body}</p>
        <div className="desk-row"><button type="button" className="desk-btn" onClick={() => mark(true)}>I had it</button><button type="button" className="desk-btn" onClick={() => mark(false)}>Not yet</button></div>
      </>}
    </section>
  )
}

export default function TrainingClient({ user, scripts, targets, team, rows, scores, practised, loadError }: { user: DeskUser; scripts: Script[]; targets: Targets; team: { email: string; name: string }[]; rows: WorkRow[]; scores: Score[]; practised: Record<string, { tries: number; good: number }>; loadError: string | null }) {
  const router = useRouter()
  const now = useNow()
  const [form, setForm] = useState(targets)
  const [message, setMessage] = useState('')
  const lead = seesAll(user)
  const day = now ? numbers(rows, team.map(m => m.email), new Date(now.getFullYear(), now.getMonth(), now.getDate())) : []
  const week = now ? numbers(rows, team.map(m => m.email), new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)) : []
  const nameOf = (email: string) => team.find(m => m.email === email)?.name ?? email
  const board = [...week].sort((a, b) => b.meetings - a.meetings || b.connected - a.connected || b.calls - a.calls)
  const against = (n: number, target: number) => (target ? `${n} of ${target}` : String(n))
  async function saveTargets(e: React.FormEvent) {
    e.preventDefault()
    const r = await send('POST', '/api/desk/training', { action: 'targets', ...form })
    setMessage(r.error ?? 'Saved'); if (!r.error) router.refresh()
  }

  return (
    <DeskShell user={user} active="training" eyebrow="Team" title="Training and targets">
      {loadError && <div className="desk-error" role="alert">This could not be loaded: {loadError}</div>}

      <section className="desk-card desk-scroll">
        <h2>Targets and standings</h2>
        <table className="desk-table">
          <thead><tr><th>Person</th><th>Calls today</th><th>Connected today</th><th>Meetings, 7 days</th><th>Calls, 7 days</th></tr></thead>
          <tbody>{board.map(p => {
            const d = day.find(x => x.email === p.email)
            return <tr key={p.email}><td>{nameOf(p.email)}</td><td>{against(d?.calls ?? 0, targets.calls_per_day)}</td><td>{against(d?.connected ?? 0, targets.connects_per_day)}</td><td>{against(p.meetings, targets.meetings_per_week)}</td><td>{p.calls}</td></tr>
          })}</tbody>
        </table>
        {!board.length && <p className="desk-muted">No one is on the team yet.</p>}
        {lead && (
          <form className="desk-row" onSubmit={saveTargets}>
            {([['calls_per_day', 'Calls a day'], ['connects_per_day', 'Connects a day'], ['meetings_per_week', 'Meetings a week']] as const).map(([k, label]) => (
              <label key={k} className="desk-field">{label}<input className="desk-input" type="number" min={0} max={2000} value={form[k]} onChange={e => setForm({ ...form, [k]: Number(e.target.value) })} /></label>
            ))}
            <button type="submit" className="desk-btn">Set targets</button>{message && <span role="status">{message}</span>}
          </form>
        )}
      </section>

      <section className="desk-card desk-col"><h2>Call scripts</h2>{scripts.filter(s => s.kind === 'script').map(s => <Editable key={s.key} script={s} canEdit={lead} />)}</section>
      <section className="desk-card desk-col"><h2>Pushback and answers</h2>{scripts.filter(s => s.kind === 'objection').map(s => <Editable key={s.key} script={s} canEdit={lead} />)}</section>
      <Practice objections={scripts.filter(s => s.kind === 'objection')} />

      {lead && Object.keys(practised).length > 0 && (
        <section className="desk-card desk-col"><h2>Who has practised</h2>
          {Object.entries(practised).map(([email, r]) => <div key={email} className="desk-row" style={{ justifyContent: 'space-between' }}><span>{nameOf(email)}</span><span>{r.tries} tries · {r.good} they had</span></div>)}
        </section>
      )}

      <section className="desk-card desk-col">
        <h2>{lead ? 'Call scores' : 'Your call scores'}</h2>
        {!scores.length && <p className="desk-muted">No calls have been scored yet.</p>}
        {scores.map(s => (
          <div key={s.call_id}>
            <strong>{average(s.scores)} of 5</strong>{lead ? ` · ${nameOf(s.sdr)}` : ''}
            <br /><span className="desk-muted">{CRITERIA.map(c => `${c.label} ${s.scores[c.key] ?? '—'}`).join(' · ')}</span>
            {s.comment && <p style={{ margin: 0 }}>{s.comment}</p>}
          </div>
        ))}
      </section>
    </DeskShell>
  )
}
