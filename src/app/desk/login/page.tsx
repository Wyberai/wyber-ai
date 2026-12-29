'use client'
import { useState } from 'react'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { createClient } from '@/lib/supabase/client'
import { EMAIL_CODE_LENGTH, EMAIL_CODE_MIN_LENGTH } from '@/lib/auth/otp-length'
import '../desk.css'

/** Staff sign-in: a code to the work email. No welcome email, referral or signup tracking; access comes from the team list. */
export default function DeskLoginPage() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    const { error: err } = await createClient().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${location.origin}/auth/callback?next=/desk` } })
    setBusy(false)
    if (err) setError(err.message); else setSent(true)
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    const { error: err } = await createClient().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    if (err) { setError(err.message); setBusy(false); return }
    window.location.href = '/desk'
  }

  return (
    <div className="desk">
      <main className="desk-signin">
        <div className="desk-card">
          <WyberLogo theme="auto" markSize={30} />
          <h1>Sales desk</h1>
          <p>{sent ? `We sent a code to ${email.trim()}.` : 'Sign in with your work email. Only invited staff can get in.'}</p>
          <form className="desk-col" style={{ marginTop: 18 }} onSubmit={sent ? verify : sendCode}>
            {sent
              ? <label className="desk-field">Code<input className="desk-input" inputMode="numeric" autoComplete="one-time-code" autoFocus required minLength={EMAIL_CODE_MIN_LENGTH} maxLength={EMAIL_CODE_LENGTH} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label>
              : <label className="desk-field">Work email<input className="desk-input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>}
            {error && <div className="desk-error" role="alert">{error}</div>}
            <button type="submit" className="desk-btn" data-main="true" disabled={busy}>{busy ? 'One moment…' : sent ? 'Sign in' : 'Email me a sign-in code'}</button>
            {sent && <button type="button" className="desk-btn" onClick={() => { setSent(false); setCode(''); setError('') }}>Use a different email</button>}
          </form>
        </div>
      </main>
    </div>
  )
}
