'use client'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Device } from '@twilio/voice-sdk'
import { DeskShell, send } from '@/components/desk/DeskShell'
import { OUTCOME_LABEL, OUTCOMES, type DeskUser, type Outcome } from '@/lib/desk/rules'

type Provider = 'twilio' | 'plivo'
interface Person { id: string; name: string; company: string | null; need: string | null; number: string }
type Phase = 'off' | 'joining' | 'finding' | 'ringing' | 'talking' | 'logging' | 'empty'

export default function PowerClient({ user, us, india }: { user: DeskUser; us: boolean; india: boolean }) {
  const [provider, setProvider] = useState<Provider>(india ? 'plivo' : 'twilio')
  const [phase, setPhase] = useState<Phase>('off')
  const [person, setPerson] = useState<Person | null>(null)
  const [callId, setCallId] = useState('')
  const [outcome, setOutcome] = useState<Outcome | ''>('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [count, setCount] = useState({ dials: 0, spoke: 0 })
  const seen = useRef<string[]>([])
  const device = useRef<Device | null>(null)

  const leave = useCallback(() => { device.current?.destroy(); device.current = null }, [])
  useEffect(() => leave, [leave])

  async function start() {
    setError(''); setPhase('joining'); seen.current = []
    try {
      if (provider === 'twilio') {
        // Any lead will do to ask for a pass; the room is decided by who is signed in.
        const r = await send<{ token: string }>('POST', '/api/desk/voice/token', { room: true })
        if (r.error) throw new Error(r.error)
        const { Device } = await import('@twilio/voice-sdk')
        device.current = new Device(r.token)
        const c = await device.current.connect({ params: { room: '1' } })
        c.on('disconnect', stop)
      } else {
        const r = await send('POST', '/api/desk/power', { action: 'start', provider })
        if (r.error) throw new Error(r.error)
      }
      setPhase('finding')
    } catch (e) {
      leave(); setPhase('off'); setError(e instanceof Error ? e.message : 'Could not start')
    }
  }

  function stop() {
    if (callId) send('POST', '/api/desk/power', { action: 'drop', provider, callId })
    leave(); setPhase('off'); setPerson(null); setCallId('')
  }

  // Ring the next person, once the SDR is in their room.
  useEffect(() => {
    if (phase !== 'finding') return
    let tries = 0, over = false
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      const r = await send<{ waiting?: boolean; done?: boolean; callId?: string; lead?: Person }>('POST', '/api/desk/power', { action: 'next', provider, skip: seen.current })
      if (over) return
      if (r.error) { setError(r.error); leave(); return setPhase('off') }
      if (r.waiting) {
        if (++tries > 20) { setError(provider === 'plivo' ? 'Your phone was not picked up.' : 'You are not connected. Press start again.'); leave(); return setPhase('off') }
        timer = setTimeout(ask, 2000); return
      }
      if (r.done) return setPhase('empty')
      seen.current.push(r.lead!.id)
      setPerson(r.lead!); setCallId(r.callId!); setOutcome(''); setNote(''); setError(''); setPhase('ringing')
      setCount(c => ({ ...c, dials: c.dials + 1 }))
    }
    timer = setTimeout(ask, 1000)
    return () => { over = true; clearTimeout(timer) }
  }, [phase, provider, leave])

  const save = useCallback(async (how: Outcome, words: string, id: string) => {
    const r = await send('POST', `/api/desk/leads/${id}/log`, { outcome: how, note: words })
    if (r.error) { setError(r.error); return false }
    return true
  }, [])

  // Watch the call: nobody answered is logged and passed over; an answer hands the SDR the form.
  useEffect(() => {
    if ((phase !== 'ringing' && phase !== 'talking') || !callId || !person) return
    let over = false
    const t = setInterval(async () => {
      const r = await fetch(`/api/desk/power?call=${callId}`).then(x => x.json()).catch(() => ({})) as { status?: string }
      if (over || !r.status) return
      if (r.status === 'in-progress' && phase === 'ringing') { setPhase('talking'); setCount(c => ({ ...c, spoke: c.spoke + 1 })) }
      else if (['busy', 'no-answer', 'failed', 'canceled'].includes(r.status)) {
        over = true; clearInterval(t)
        if (r.status !== 'failed') await save(r.status === 'busy' ? 'busy' : 'no_answer', '', person.id)
        setPhase('finding')
      } else if (r.status === 'completed') { over = true; clearInterval(t); setPhase('logging') }
    }, 2000)
    return () => { over = true; clearInterval(t) }
  }, [phase, callId, person, save])

  async function finish(e: React.FormEvent) {
    e.preventDefault()
    if (!person || !outcome) return setError('Pick an outcome')
    if (phase === 'talking' || phase === 'ringing') await send('POST', '/api/desk/power', { action: 'drop', provider, callId })
    if (await save(outcome, note, person.id)) { setError(''); setPhase('finding') }
  }
  async function machine() {
    if (!person) return
    await send('POST', '/api/desk/power', { action: 'drop', provider, callId })
    if (await save('voicemail', '', person.id)) setPhase('finding')
  }

  const running = phase !== 'off'
  return (
    <DeskShell user={user} active="power" eyebrow="Calling" title="Power dialer"
      actions={running ? <button type="button" className="desk-btn" onClick={stop}>Stop</button> : <button type="button" className="desk-btn" data-main="true" disabled={provider === 'plivo' ? !india : !us} onClick={start}>Start</button>}>
      <section className="desk-card desk-col">
        <div className="desk-row" role="group" aria-label="Where to call">
          <button type="button" className="desk-btn" disabled={running} aria-pressed={provider === 'plivo'} onClick={() => setProvider('plivo')}>India (your phone)</button>
          <button type="button" className="desk-btn" disabled={running} aria-pressed={provider === 'twilio'} onClick={() => setProvider('twilio')}>US and Canada (this computer)</button>
        </div>
        <p className="desk-muted">Calls one person at a time and only people who asked us to get in touch. Calls are recorded and they are told. Everyone else is on the Dialer page.</p>
        {provider === 'plivo' ? !india && <p className="desk-note">India calling is not set up yet.</p> : !us && <p className="desk-note">US calling is not set up yet.</p>}
        <span className="desk-muted">This sitting: {count.dials} dialled · {count.spoke} answered</span>
      </section>
      {error && <div className="desk-error" role="alert">{error}</div>}
      {phase === 'joining' && <p role="status">Connecting you…</p>}
      {phase === 'finding' && <p role="status">{provider === 'plivo' && !count.dials ? 'Pick up your phone and stay on the line. ' : ''}Finding the next person…</p>}
      {phase === 'empty' && <section className="desk-card"><p className="desk-muted">Nobody else can be rung right now. Press Stop.</p></section>}
      {person && (phase === 'ringing' || phase === 'talking' || phase === 'logging') && (
        <div className="desk-two">
          <section className="desk-card desk-col">
            <h2 style={{ margin: 0 }}>{person.name}</h2>
            <p className="desk-muted">{person.company} · {person.number}</p>
            <span className="desk-chip" data-tone={phase === 'talking' ? 'ok' : 'info'}>{phase === 'ringing' ? 'Ringing' : phase === 'talking' ? 'Connected' : 'Call ended'}</span>
            {person.need && <p style={{ margin: 0 }}><strong>Need:</strong> {person.need}</p>}
            <div className="desk-row">
              <Link className="desk-btn" href={`/desk/leads/${person.id}`} target="_blank">Full details</Link>
              {phase !== 'logging' && <button type="button" className="desk-btn" onClick={machine}>Voicemail, next</button>}
            </div>
          </section>
          <form className="desk-card desk-col" onSubmit={finish}>
            <h2>How did it go?</h2>
            <div className="desk-two" role="group" aria-label="Outcome">
              {OUTCOMES.map(o => <button key={o} type="button" className="desk-btn" aria-pressed={outcome === o} onClick={() => setOutcome(o)}>{OUTCOME_LABEL[o]}</button>)}
            </div>
            <label className="desk-field">What was said<textarea className="desk-input" rows={4} value={note} onChange={e => setNote(e.target.value)} /></label>
            <button type="submit" className="desk-btn" data-main="true">Save and next</button>
          </form>
        </div>
      )}
    </DeskShell>
  )
}
