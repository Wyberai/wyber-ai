'use client'
import { useEffect, useState } from 'react'

export function Confirmed() {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    // The link carries sign-in keys after the #. They are not used here, so they are taken out of the address bar at once.
    setFailed(/[#&]error(_code)?=/.test(window.location.hash))
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
  }, [])
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24, gap: 10, background: '#fff', color: '#111' }}>
      <h1 style={{ fontSize: 22, margin: 0 }}>{failed ? 'That link no longer works' : 'Your email is confirmed'}</h1>
      <p style={{ fontSize: 15, margin: 0, maxWidth: 360, lineHeight: 1.6, color: '#444' }}>
        {failed ? 'It may have expired or been used already. Go back to the app and try signing in.' : 'Go back to the app and sign in with your email and password.'}
      </p>
    </main>
  )
}
