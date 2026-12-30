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
          <p>This email has not been added to the sales desk. Ask your team lead to add it, then reload.</p>
          <button type="button" className="desk-btn" data-main="true" style={{ marginTop: 16 }} onClick={other}>Use a different email</button>
        </div>
      </main>
    </div>
  )
}
