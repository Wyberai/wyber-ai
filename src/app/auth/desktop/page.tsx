'use client'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { SignalFrame } from '@/components/signal/SignalFrame'
import { createClient } from '@/lib/supabase/client'

// Opened in the person's normal browser by the WyberAi desktop app. If they are not signed in, they sign in here the usual way
// (Google, GitHub or email), come straight back, and press one button that hands the sign-in to the app.
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/

function Handoff() {
  const challenge = useSearchParams().get('challenge') || ''
  const valid = CHALLENGE.test(challenge)
  const [email, setEmail] = useState<string | null | undefined>(undefined)
  const [state, setState] = useState<'ready' | 'sending' | 'sent' | 'error'>('ready')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!valid) return
    createClient().auth.getUser().then(({ data: { user } }) => {
      if (!user) { window.location.replace(`/login?next=${encodeURIComponent(`/auth/desktop?challenge=${challenge}`)}`); return }
      setEmail(user.email ?? '')
    })
  }, [valid, challenge])

  const open = async () => {
    setState('sending'); setError('')
    try {
      const res = await fetch('/api/auth/desktop/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challenge }) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.url) throw new Error(json.error || 'Could not hand the sign-in to the app.')
      setState('sent')
      window.location.href = json.url
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setState('error') }
  }

  return (
    <div className="sg-auth"><div className="sg-actx">
      <span className="sg-mono sg-eyebrow">WyberAi desktop</span>
      {!valid ? (
        <>
          <h2>This link did not come from the app.</h2>
          <p className="sg-sub2">Open the WyberAi desktop app and press “Continue in your browser” again.</p>
        </>
      ) : email === undefined ? (
        <h2>One moment…</h2>
      ) : state === 'sent' ? (
        <>
          <h2>You are signed in on the desktop app.</h2>
          <p className="sg-sub2">If your browser asked to open WyberAi, choose Open. You can close this tab now.</p>
        </>
      ) : (
        <>
          <h2>Sign in the WyberAi desktop app{email ? <> as <span className="sg-em">{email}</span></> : ''}?</h2>
          <p className="sg-sub2">Only continue if you just pressed “Continue in your browser” in the WyberAi desktop app on this computer.</p>
          <button className="sg-btn" type="button" style={{ width: '100%' }} onClick={open} disabled={state === 'sending'}>{state === 'sending' ? 'Opening…' : 'Open WyberAi desktop'}</button>
          <p className="sg-ferr" role="alert">{error}</p>
        </>
      )}
    </div></div>
  )
}

export default function DesktopAuthPage() {
  return (
    <SignalFrame bare>
      <div className="sg-wrap"><Suspense fallback={null}><Handoff /></Suspense></div>
    </SignalFrame>
  )
}
