'use client'
import { useEffect, useRef, useState } from 'react'
import { send } from './DeskShell'

type Plivo = { client: { on: (e: string, f: (x?: unknown) => void) => void; loginWithAccessToken: (t: string) => void; call: (to: string, headers: Record<string, string>) => void; hangup: () => void; logout: () => void } }

/** A recorded call to an Indian lead: our system rings the SDR's phone first, or the browser places it where allowed. */
export default function IndiaCall({ leadId, label, browser, onStart }: { leadId: string; label: string; browser?: boolean; onStart?: () => void }) {
  const [state, setState] = useState<'idle' | 'starting' | 'ringing' | 'live'>('idle')
  const [error, setError] = useState('')
  const plivo = useRef<Plivo | null>(null)
  const end = () => { plivo.current?.client.logout(); plivo.current = null; setState('idle') }
  useEffect(() => () => { plivo.current?.client.logout(); plivo.current = null }, [leadId])

  async function start(inBrowser: boolean) {
    setError(''); setState('starting')
    const r = await send<{ token?: string; callId?: string; ringing?: boolean }>('POST', '/api/desk/voice/india', { leadId, browser: inBrowser })
    if (r.error) { setState('idle'); return setError(r.error) }
    onStart?.()
    if (!r.token) return setState('ringing')
    try {
      const Sdk = (await import('plivo-browser-sdk')).default as unknown as new (o: object) => Plivo
      const p = new Sdk({ permOnClick: true })
      plivo.current = p
      p.client.on('onLogin', () => p.client.call('desk', { 'X-PH-Call': r.callId! }))
      p.client.on('onCallAnswered', () => setState('live'))
      p.client.on('onCallTerminated', end)
      p.client.on('onCallFailed', c => { setError(`The call failed: ${String(c)}`); end() })
      p.client.on('onLoginFailed', c => { setError(`Plivo sign-in failed: ${String(c)}`); end() })
      p.client.loginWithAccessToken(r.token)
    } catch (e) {
      end(); setError(e instanceof Error ? e.message : 'The call could not start')
    }
  }

  return (
    <span className="desk-row">
      {state === 'idle' && <button type="button" className="desk-btn" data-main="true" onClick={() => start(false)}>{label}</button>}
      {state === 'idle' && browser && <button type="button" className="desk-btn" onClick={() => start(true)}>Call from this computer</button>}
      {state === 'starting' && <span role="status">Starting…</span>}
      {state === 'ringing' && <><span role="status">Your phone will ring. Pick up to be connected, and tell them the call is recorded.</span><button type="button" className="desk-btn" onClick={() => setState('idle')}>Done</button></>}
      {state === 'live' && <span role="status">On the call</span>}
      {(state === 'live' || (state === 'starting' && plivo.current)) && <button type="button" className="desk-btn" onClick={() => { plivo.current?.client.hangup(); end() }}>Hang up</button>}
      {error && <span className="desk-error" role="alert">{error}</span>}
    </span>
  )
}
