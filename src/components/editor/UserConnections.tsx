'use client'
// Each person who uses the app connects their own Google Calendar. Off unless NEXT_PUBLIC_USER_CONNECTIONS=on.
import { useState } from 'react'

export const USER_CONNECTIONS_ON = process.env.NEXT_PUBLIC_USER_CONNECTIONS === 'on'

export function UserConnections({ projectId }: { projectId: string }) {
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const install = async () => {
    setBusy(true); setSaid('')
    const data = await fetch(`/api/projects/${projectId}/user-connections`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, clientSecret }) }).then(r => r.json()).catch(() => ({ error: 'Could not reach the server.' }))
    if (data.ok) setClientSecret('')
    setSaid(data.ok ? `Installed. In Google Cloud, add this redirect address: ${data.redirect}. Then ask the chat for a "Connect my calendar" button that calls the connect-google function with {action:"start"}, and sends the code and state Google returns back with {action:"finish"}.` : String(data.error))
    setBusy(false)
  }
  return (
    <details className="wy-form" style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <summary>Let your app&apos;s users connect their own Google Calendar</summary>
      <label style={{ display: 'block', marginTop: 6 }}>Google client ID<input value={clientId} onChange={e => setClientId(e.target.value)} style={{ display: 'block', width: '100%', boxSizing: 'border-box' }} /></label>
      <label style={{ display: 'block', marginTop: 6 }}>Google client secret<input type="password" autoComplete="off" value={clientSecret} onChange={e => setClientSecret(e.target.value)} style={{ display: 'block', width: '100%', boxSizing: 'border-box' }} /></label>
      <p style={{ color: 'var(--ide-text3)' }}>Both go to your own Supabase project and are not kept by us. Events are read only.</p>
      <button type="button" onClick={install} disabled={busy || !clientId || !clientSecret}>{busy ? 'Installing…' : 'Install'}</button>
      {said && <p role="status" style={{ overflowWrap: 'anywhere' }}>{said}</p>}
    </details>
  )
}
