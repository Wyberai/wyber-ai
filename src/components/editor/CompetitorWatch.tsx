'use client'
// Competitor watch: the businesses the owner names, what is newly public about each and where it was read, and one press
// to answer it with a post or a change to the app.
import { useCallback, useEffect, useState } from 'react'
import { MAX_COMPETITORS, type Competitor, type Watch } from '@/lib/social/competitors'
import { refreshCredits } from './refresh-credits'
import { askChat } from './ReadinessPanel'
import { about, box, choice, field, main, note, row, small } from './social-ui'

type View = { watch: Watch; estimate: { from: number; to: number }; guesses?: string[]; spent?: number; found?: number }

export function CompetitorWatch({ projectId, onPost }: { projectId: string; onPost: (idea: string) => void }) {
  const [data, setData] = useState<View | null>(null)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [guesses, setGuesses] = useState<string[]>([])
  const [orders, setOrders] = useState<{ instructions: string; schedule: Watch['schedule']; cap: number } | null>(null)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const [said, setSaid] = useState('')

  const call = useCallback(async (body: Record<string, unknown>) => {
    try {
      const res = await fetch('/api/social/competitors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) })
      const d = await res.json().catch(() => ({}))
      if (body.action === 'research') refreshCredits()
      if (res.ok) { setProblem(''); return d as View }
      setProblem(String(d.error || 'Could not do that just now.'))
    } catch { setProblem('Could not reach us. Check your connection.') }
    return null
  }, [projectId])

  useEffect(() => {
    let gone = false
    void (async () => { const d = await call({ action: 'load' }); if (!gone && d) setData(d) })()
    return () => { gone = true }
  }, [call])

  const send = async (body: Record<string, unknown>, mark: string) => {
    setBusy(mark); setSaid('')
    const d = await call(body)
    setBusy('')
    if (d) setData(d)
    return d
  }
  const add = async (who: string, site = '') => {
    if (await send({ action: 'add', name: who, url: site }, 'add')) { setName(''); setUrl(''); setGuesses(g => g.filter(x => x !== who)) }
  }
  const look = async (c: Competitor) => {
    const d = await send({ action: 'research', id: c.id }, c.id)
    if (d) setSaid(d.found ? `Found ${d.found} new thing${d.found === 1 ? '' : 's'} about ${c.name}. Charged ${d.spent} credits.` : `Nothing new about ${c.name}. Charged ${d.spent} credits.`)
  }

  if (!data) return <div style={{ ...box, ...note }}>{problem || 'Opening Competitor watch…'}</div>
  const w = data.watch
  const o = orders ?? { instructions: w.instructions, schedule: w.schedule, cap: w.cap }

  return (
    <div>
      <div style={box}>
        <div style={{ ...note, marginBottom: 6 }}>Who do you compete with? Up to {MAX_COMPETITORS}. A website helps us find the right business.</div>
        {w.competitors.length < MAX_COMPETITORS && (
          <>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Their business name" aria-label="Competitor name" style={field} />
            <input value={url} onChange={e => setUrl(e.target.value)} maxLength={300} placeholder="Their website (optional)" aria-label="Competitor website" style={{ ...field, marginTop: 6 }} />
            <div style={row}>
              <button type="button" {...main} disabled={!name.trim() || busy === 'add'} onClick={() => add(name, url)}>Add</button>
              <button type="button" {...small} disabled={busy === 'guess'} onClick={async () => { const d = await send({ action: 'guess' }, 'guess'); if (d) { setGuesses(d.guesses ?? []); if (!d.guesses?.length) setSaid('We do not know your competitors. Type their names.') } }}>{busy === 'guess' ? 'Thinking…' : 'Guess for me (free)'}</button>
            </div>
            {guesses.length > 0 && (
              <>
                <div style={{ ...note, marginTop: 8 }}>Guesses, not checked. Add the ones that are right.</div>
                <div style={row}>{guesses.map(g => <button key={g} type="button" {...small} onClick={() => add(g)}>+ {g}</button>)}</div>
              </>
            )}
          </>
        )}
      </div>

      <div style={box}>
        <div style={{ ...note, marginBottom: 6 }}>Tell us what to watch for. We follow this every time.</div>
        <textarea value={o.instructions} onChange={e => setOrders({ ...o, instructions: e.target.value })} rows={2} maxLength={600} aria-label="What to watch for" placeholder="For example: their delivery charges and festival offers" style={{ ...field, resize: 'vertical' }} />
        <div style={row}>
          <span style={note}>Look</span>
          <select aria-label="How often" value={o.schedule} onChange={e => setOrders({ ...o, schedule: e.target.value as Watch['schedule'] })} style={choice}>
            <option value="off">only when I ask</option><option value="weekly">every week</option><option value="daily">every day</option>
          </select>
          <span style={note}>spending at most</span>
          <input type="number" min={0} max={2000} value={o.cap} aria-label="Most credits a month" onChange={e => setOrders({ ...o, cap: Math.round(Number(e.target.value)) })} style={{ ...field, width: 72 }} />
          <span style={note}>credits a month</span>
        </div>
        <div style={row}>
          <button type="button" {...(orders ? main : small)} disabled={!orders || busy === 'settings'} onClick={async () => { if (await send({ action: 'settings', ...o }, 'settings')) { setOrders(null); setSaid('Saved.') } }}>Save</button>
          <span style={note}>{w.schedule === 'off' ? 'Nothing runs by itself.' : `${w.spent} of ${w.cap} credits used this month. We notify you only when something is new.`}</span>
        </div>
      </div>

      {said && <div role="status" style={{ ...note, marginBottom: 8 }}>{said}</div>}
      {problem && <div role="alert" style={{ ...note, color: 'var(--app-bad)', marginBottom: 8 }}>{problem}</div>}

      {w.competitors.map(c => (
        <div key={c.id} style={box}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <span style={{ fontWeight: 700 }}>{c.name}</span>
            <span style={note}>{c.checkedAt ? `Looked ${new Date(c.checkedAt).toLocaleDateString()}` : 'Not looked yet'}</span>
          </div>
          <div style={row}>
            <button type="button" {...main} disabled={!!busy} onClick={() => look(c)}>{busy === c.id ? 'Looking…' : `Look now · ${about(data.estimate)}`}</button>
            <button type="button" {...small} disabled={!!busy} onClick={() => { if (window.confirm(`Stop watching ${c.name}?`)) void send({ action: 'removeCompetitor', id: c.id }, 'remove') }}>Remove</button>
          </div>
          {c.findings.map(f => (
            <div key={f.id} style={{ borderTop: '1px solid var(--app-line)', marginTop: 8, paddingTop: 8 }}>
              <div><span style={{ ...note, textTransform: 'capitalize' }}>{f.kind}: </span>{f.text}</div>
              <a href={f.source} target="_blank" rel="noopener noreferrer" style={{ ...note, textDecoration: 'underline', wordBreak: 'break-all' }}>Where we read it</a>
              {f.action && <div style={{ ...note, marginTop: 4 }}>You could: {f.action}</div>}
              <div style={row}>
                <button type="button" {...small} onClick={() => onPost(`Answer this about a competitor, without naming them: ${f.action || f.text}`)}>Write a post about it</button>
                <button type="button" {...small} onClick={() => askChat(`In my app: ${f.action || f.text}`)}>Change my app</button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
