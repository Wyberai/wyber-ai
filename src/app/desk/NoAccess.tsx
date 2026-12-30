'use client'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { createClient } from '@/lib/supabase/client'
import './desk.css'

/** Signed in, but not on the sales team. */
export default function NoAccess() {
  const other = async () => { await createClient().auth.signOut(); window.location.href = '/desk/login' }
  return (
    <div className="desk">
      <main className="desk-signin">
        <div className="desk-card">
          <WyberLogo theme="auto" markSize={30} />
          <h1>Not on the team yet</h1>
          <p>Sign in with Google using the work email your team lead added to the sales desk.</p>
          <button type="button" className="desk-btn" data-main="true" style={{ marginTop: 16 }} onClick={other}>Sign in with Google</button>
        </div>
      </main>
    </div>
  )
}
