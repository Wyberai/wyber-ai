'use client'
// Sign in to WyberAi through a company's own sign-on. Off unless NEXT_PUBLIC_TEAM_SSO=on; each company's domain has to be
// added to our own database's sign-in settings first.
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export const TEAM_SSO_ON = process.env.NEXT_PUBLIC_TEAM_SSO === 'on'

export function CompanySignIn() {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState('')
  const go = async (e: React.FormEvent) => {
    e.preventDefault()
    setProblem('')
    const { data, error } = await createClient().auth.signInWithSSO({ domain: email.split('@').pop()!.trim().toLowerCase(), options: { redirectTo: `${window.location.origin}/auth/callback` } })
    if (data?.url) window.location.assign(data.url)
    else setProblem(error?.message || 'Your company is not set up for this yet.')
  }
  return (
    <div style={{ textAlign: 'center', marginTop: 12, fontSize: 13 }}>
      {!open ? <button type="button" onClick={() => setOpen(true)} style={{ background: 'none', border: 'none', textDecoration: 'underline', color: 'inherit', cursor: 'pointer' }}>Sign in through your company</button> : (
        <form className="wy-form" onSubmit={go} style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <input type="email" required autoFocus aria-label="Work email" placeholder="Work email" value={email} onChange={e => setEmail(e.target.value)} />
          <button type="submit">Continue</button>
        </form>
      )}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}
