'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { DeskShell, send } from '@/components/desk/DeskShell'
import { KIND_LABEL, KINDS, STARTERS, TRIGGERS, type CadenceStep, type Sequence } from '@/lib/desk/cadence-rules'
import type { Task } from '@/lib/desk/cadence'
import { seesAll, type DeskUser } from '@/lib/desk/rules'
import { whatsappLink } from '@/lib/desk/speed'

const BLANK: Sequence = { id: '', name: '', trigger: 'manual', active: false, steps: [{ day: 0, kind: 'call', subject: '', body: '' }] }

function Editor({ seq, onSaved }: { seq: Sequence; onSaved: () => void }) {
  const [form, setForm] = useState(seq)
  const [message, setMessage] = useState('')
  const step = (i: number, patch: Partial<CadenceStep>) => setForm(f => ({ ...f, steps: f.steps.map((s, n) => (n === i ? { ...s, ...patch } : s)) }))
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const r = await send('POST', '/api/desk/sequences', { action: 'save', ...form, id: form.id || undefined })
    setMessage(r.error ?? 'Saved')
    if (!r.error) onSaved()
  }
  return (
    <form className="desk-col" onSubmit={save}>
      <div className="desk-two">
        <label className="desk-field">Name<input className="desk-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label className="desk-field">Starts when
          <select className="desk-input" value={form.trigger} onChange={e => setForm({ ...form, trigger: e.target.value })}>
            {TRIGGERS.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
      </div>
      {form.steps.map((s, i) => (
        <div key={i} className="desk-card desk-col">
          <div className="desk-row">
            <label className="desk-field">Day<input className="desk-input" type="number" min={0} max={365} value={s.day} onChange={e => step(i, { day: Number(e.target.value) })} /></label>
            <label className="desk-field">Step
              <select className="desk-input" value={s.kind} onChange={e => step(i, { kind: e.target.value as CadenceStep['kind'] })}>
                {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </label>
            <button type="button" className="desk-btn" disabled={form.steps.length === 1} onClick={() => setForm({ ...form, steps: form.steps.filter((_, n) => n !== i) })}>Remove</button>
          </div>
          {s.kind === 'email' && <label className="desk-field">Subject<input className="desk-input" value={s.subject} onChange={e => step(i, { subject: e.target.value })} /></label>}
          <label className="desk-field">{s.kind === 'email' ? 'Email' : s.kind === 'whatsapp' ? 'Message' : 'What to say or do'}
            <textarea className="desk-input" rows={s.kind === 'email' ? 6 : 2} value={s.body} onChange={e => step(i, { body: e.target.value })} />
          </label>
        </div>
      ))}
      <label className="desk-check"><input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />Switched on</label>
      <div className="desk-row">
        <button type="button" className="desk-btn" disabled={form.steps.length >= 12} onClick={() => setForm({ ...form, steps: [...form.steps, { day: form.steps[form.steps.length - 1].day + 2, kind: 'call', subject: '', body: '' }] })}>Add a step</button>
        <button type="submit" className="desk-btn" data-main="true">Save</button>
        {message && <span role="status">{message}</span>}
      </div>
    </form>
  )
}

export default function SequencesClient({ user, tasks: first, sequences, loadError, results, bulk }: { results: Record<string, { leads: number; replied: number; booked: number }>; bulk: React.ReactNode; user: DeskUser; tasks: Task[]; sequences: Sequence[]; loadError: string | null }) {
  const router = useRouter()
  const [tasks, setTasks] = useState(first)
  const [open, setOpen] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  async function done(t: Task) {
    const r = await send('POST', '/api/desk/sequences', { action: 'done', leadId: t.contactId })
    if (r.error) return setMessage(r.error)
    setTasks(all => all.filter(x => x.id !== t.id))
  }
  async function starter(name: string) {
    const r = await send('POST', '/api/desk/sequences', { action: 'starter', name })
    setMessage(r.error ?? 'Added, switched off. Read the words, then switch it on.')
    router.refresh()
  }
  const missing = STARTERS.filter(s => !sequences.some(x => x.name === s.name))

  return (
    <DeskShell user={user} active="sequences" eyebrow="Email and call plans" title="Sequences">
      {loadError && <div className="desk-error" role="alert">Sequences could not be loaded: {loadError}</div>}
      {message && <div className="desk-note" role="status">{message}</div>}
      <section className="desk-card desk-col">
        <h2>Due now</h2>
        {!tasks.length && <p className="desk-muted">No calls, messages or tasks are due.</p>}
        {tasks.map(t => {
          const wa = t.kind === 'whatsapp' ? whatsappLink(t.phone, t.text) : null
          return (
            <div key={t.id} className="desk-row" style={{ justifyContent: 'space-between' }}>
              <span><span className="desk-chip" data-tone="info">{KIND_LABEL[t.kind]}</span> <Link href={`/desk/leads/${t.contactId}`}>{t.name}</Link>{t.company ? ` · ${t.company}` : ''}<br /><span className="desk-muted">{t.sequence}{t.text ? ` · ${t.text}` : ''}</span></span>
              <span className="desk-row">
                {t.kind === 'call' && <Link className="desk-btn" href={`/desk/leads/${t.contactId}`}>Call and log</Link>}
                {wa && <a className="desk-btn" href={wa} target="_blank" rel="noreferrer">Open WhatsApp</a>}
                {t.kind !== 'call' && <button type="button" className="desk-btn" onClick={() => done(t)}>Done</button>}
              </span>
            </div>
          )
        })}
      </section>

      {bulk}

      {seesAll(user) && (
        <section className="desk-card desk-col">
          <h2>Your sequences</h2>
          <p className="desk-muted">Email steps send themselves. Calls, WhatsApp and tasks appear above for the lead&rsquo;s owner. A reply, a booked meeting or an opt-out stops everything.</p>
          {sequences.map(s => (
            <div key={s.id} className="desk-col">
              <div className="desk-row" style={{ justifyContent: 'space-between' }}>
                <span><strong>{s.name}</strong> <span className="desk-chip" data-tone={s.active ? 'ok' : 'warn'}>{s.active ? 'On' : 'Off'}</span><br /><span className="desk-muted">{TRIGGERS.find(t => t.key === s.trigger)?.label} · {s.steps.map(x => `day ${x.day} ${KIND_LABEL[x.kind].toLowerCase()}`).join(', ')}</span>{results[s.id] && <><br /><span className="desk-muted">{results[s.id].leads} leads · {Math.round((results[s.id].replied / results[s.id].leads) * 100)}% replied · {results[s.id].booked} meetings</span></>}</span>
                <button type="button" className="desk-btn" onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'Close' : 'Edit'}</button>
              </div>
              {open === s.id && <Editor seq={s} onSaved={() => router.refresh()} />}
            </div>
          ))}
          <div className="desk-row">
            {missing.map(s => <button key={s.name} type="button" className="desk-btn" onClick={() => starter(s.name)}>Add “{s.name}”</button>)}
            <button type="button" className="desk-btn" onClick={() => setOpen(open === 'new' ? null : 'new')}>Write your own</button>
          </div>
          {open === 'new' && <Editor seq={BLANK} onSaved={() => { setOpen(null); router.refresh() }} />}
        </section>
      )}
    </DeskShell>
  )
}
