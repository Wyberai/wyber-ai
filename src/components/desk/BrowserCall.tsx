'use client'
import { useEffect, useRef, useState } from 'react'
import type { Call, Device } from '@twilio/voice-sdk'
import { send } from './DeskShell'

/** Ring a lead through the computer's microphone. The call is recorded, and they are told so before they are connected. */
export default function BrowserCall({ leadId, label, onStart }: { leadId: string; label: string; onStart?: () => void }) {
  const [state, setState] = useState<'idle' | 'connecting' | 'live'>('idle')
  const [error, setError] = useState('')
  const [muted, setMuted] = useState(false)
  const device = useRef<Device | null>(null)
  const call = useRef<Call | null>(null)
  const end = () => { device.current?.destroy(); device.current = null; call.current = null; setState('idle'); setMuted(false) }
  // Leaving the screen or moving to another lead hangs up.
  useEffect(() => () => { device.current?.destroy(); device.current = null }, [leadId])

  async function start() {
    setError(''); setState('connecting')
    const r = await send<{ token: string }>('POST', '/api/desk/voice/token', { leadId })
    if (r.error) { setState('idle'); return setError(r.error) }
    try {
      const { Device } = await import('@twilio/voice-sdk')
      device.current = new Device(r.token)
      const c = await device.current.connect({ params: { leadId } })
      call.current = c
      c.on('accept', () => setState('live'))
      c.on('disconnect', end); c.on('cancel', end); c.on('reject', end)
      c.on('error', (e: { message: string }) => { setError(e.message); end() })
      onStart?.()
    } catch (e) {
      end(); setError(e instanceof Error ? e.message : 'The call could not start. Allow the microphone and try again.')
    }
  }

  return (
    <span className="desk-row">
      {state === 'idle' ? <button type="button" className="desk-btn" data-main="true" onClick={start}>{label}</button> : <>
        <span role="status">{state === 'live' ? 'On the call' : 'Calling…'}</span>
        <button type="button" className="desk-btn" aria-pressed={muted} onClick={() => { call.current?.mute(!muted); setMuted(!muted) }}>{muted ? 'Unmute' : 'Mute'}</button>
        <button type="button" className="desk-btn" onClick={() => { call.current?.disconnect(); end() }}>Hang up</button>
      </>}
      {error && <span className="desk-error" role="alert">{error}</span>}
    </span>
  )
}
