'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function GoogleButton() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function signIn() {
    setBusy(true); setError('')
    const { error: err } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      // Always ask which account, so a personal one is not picked silently.
      options: { redirectTo: `${location.origin}/auth/callback?next=/desk`, queryParams: { prompt: 'select_account' } },
    })
    if (err) { setError(err.message); setBusy(false) }
  }

  return (
    <>
      {error && <div className="desk-error" role="alert">{error}</div>}
      <button type="button" className="desk-btn" data-main="true" style={{ marginTop: 18 }} disabled={busy} onClick={signIn}>{busy ? 'One moment…' : 'Continue with Google'}</button>
    </>
  )
}
