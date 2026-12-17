'use client'
// The buttons in Settings that remove something. Each one asks again before it acts, and says what happened.
import { useState, type CSSProperties } from 'react'
import { createClient } from '@/lib/supabase/client'

const RED = 'var(--app-bad)'
const solid: CSSProperties = { padding: '9px 20px', borderRadius: 8, border: 'none', background: RED, color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
const quiet: CSSProperties = { padding: '9px 20px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'var(--app-text-2)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }
const field: CSSProperties = { width: '100%', maxWidth: 260, padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'var(--app-raised)', color: 'var(--app-text)', fontSize: 14, fontFamily: 'inherit' }
const note: CSSProperties = { fontSize: 13, color: '#d5dee9', lineHeight: 1.6, marginBottom: 10 }
const off = (disabled: boolean): CSSProperties => (disabled ? { opacity: 0.4, cursor: 'not-allowed' } : {})
const buttons: CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }

const Problem = ({ text }: { text: string }) => (text ? <p role="alert" style={{ ...note, color: RED, margin: '10px 0 0' }}>{text}</p> : null)

/** Calls one of our own addresses and returns its answer, or throws with a message fit to show. */
async function call<T>(url: string, init: RequestInit | undefined, otherwise: string): Promise<T> {
  let res: Response
  try { res = await fetch(url, init) } catch { throw new Error('Network error. Please try again.') }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(res.status === 401 ? 'Please sign in again, then retry.' : data?.error || otherwise)
  return data as T
}
const said = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.')
const projects = (n: number) => `${n} project${n === 1 ? '' : 's'}`

export function DeleteAllProjects({ label }: { label: string }) {
  const [found, setFound] = useState<{ count: number; teamCount: number } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState('')

  const ask = async () => {
    setBusy(true); setError(''); setResult(''); setTyped('')
    try { setFound(await call('/api/projects/delete-all', undefined, 'Could not read your projects.')) } catch (e) { setError(said(e)) }
    setBusy(false)
  }
  const run = async () => {
    setBusy(true); setError('')
    try {
      const done = await call<{ deleted: number; kept: number }>('/api/projects/delete-all', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'DELETE' }) }, 'Could not delete your projects.')
      setFound(null)
      setResult(`Deleted ${projects(done.deleted)}.${done.kept ? ` ${projects(done.kept)} kept because the cloud database could not be removed. Try again, or email hello@wyberai.com.` : ''}`)
    } catch (e) { setError(said(e)) }
    setBusy(false)
  }

  const team = found?.teamCount ? ` ${projects(found.teamCount)} belonging to a team will be kept.` : ''
  return (
    <div>
      {!found && <button type="button" onClick={ask} disabled={busy} style={{ ...solid, ...off(busy) }}>{busy ? 'Checking…' : label}</button>}
      {found && found.count === 0 && (
        <div style={buttons}>
          <span style={{ ...note, marginBottom: 0 }}>You have no personal projects to delete.{team}</span>
          <button type="button" onClick={() => setFound(null)} style={quiet}>Close</button>
        </div>
      )}
      {found && found.count > 0 && (
        <div>
          <p style={note}>This permanently deletes <strong>{projects(found.count)}</strong>, including their code and cloud databases. It cannot be undone.{team}</p>
          <label style={{ ...note, display: 'block' }} htmlFor="delete-all-confirm">Type DELETE to confirm</label>
          <div style={buttons}>
            <input id="delete-all-confirm" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" style={field} />
            <button type="button" onClick={run} disabled={busy || typed !== 'DELETE'} style={{ ...solid, ...off(busy || typed !== 'DELETE') }}>{busy ? 'Deleting…' : `Delete ${projects(found.count)}`}</button>
            <button type="button" onClick={() => setFound(null)} disabled={busy} style={quiet}>Cancel</button>
          </div>
        </div>
      )}
      {result && <p role="status" style={{ ...note, margin: '10px 0 0' }}>{result}</p>}
      <Problem text={error} />
    </div>
  )
}

/** Deleting an account does not stop a paid plan being charged, so someone on one has to cancel it first. */
export function hasPaidPlan(profile: { plan?: string | null; subscription_status?: string | null; stripe_customer_id?: string | null } | null): boolean {
  if (!profile) return false
  return profile.subscription_status === 'active' || Boolean(profile.stripe_customer_id && profile.plan && profile.plan !== 'free')
}

export function DeleteAccount({ email, paidPlan, label, confirmLabel }: { email: string; paidPlan: boolean; label: string; confirmLabel: string }) {
  const [typed, setTyped] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (paidPlan) return <p style={{ ...note, marginBottom: 0 }}>You are on a paid plan, and deleting your account would not stop its payments. Email <a href="mailto:hello@wyberai.com" style={{ color: 'var(--app-accent)' }}>hello@wyberai.com</a> to cancel the plan first.</p>

  const matches = Boolean(email) && typed === email
  const run = async () => {
    setBusy(true); setError('')
    try {
      await call('/api/account/delete', { method: 'DELETE' }, 'Could not delete your account.')
      // The account is gone, so signing out may be refused; leaving the page is what matters.
      try { await createClient().auth.signOut({ scope: 'local' }) } catch { /* nothing left to sign out of */ }
      window.location.assign('/')
    } catch (e) { setError(said(e)); setBusy(false) }
  }

  return (
    <div>
      <label style={{ ...note, display: 'block' }} htmlFor="delete-account-confirm">{confirmLabel}</label>
      <div style={buttons}>
        <input id="delete-account-confirm" value={typed} onChange={e => { setTyped(e.target.value); setAsking(false) }} placeholder={email || 'your@email.com'} autoComplete="off" style={field} />
        {!asking && <button type="button" onClick={() => setAsking(true)} disabled={!matches} style={{ ...solid, ...off(!matches) }}>{label}</button>}
      </div>
      {asking && matches && (
        <div style={{ marginTop: 12 }}>
          <p style={note}>Last check: your account, every project, your credits and your cloud databases will be permanently deleted. There is no way to bring them back.</p>
          <div style={buttons}>
            <button type="button" onClick={run} disabled={busy} style={{ ...solid, ...off(busy) }}>{busy ? 'Deleting…' : 'Yes, delete my account'}</button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} style={quiet}>Cancel</button>
          </div>
        </div>
      )}
      <Problem text={error} />
    </div>
  )
}

export function DisconnectGitHub({ label, onDone }: { label: string; onDone: () => void }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async () => {
    setBusy(true); setError('')
    try { await call('/api/auth/github', { method: 'DELETE' }, 'Could not disconnect GitHub.'); onDone() }
    catch (e) { setError(said(e)); setBusy(false) }
  }

  if (!asking) return <button type="button" onClick={() => setAsking(true)} style={{ ...quiet, color: RED, borderColor: 'rgba(239,68,68,0.3)' }}>{label}</button>
  return (
    <div style={{ maxWidth: 280 }}>
      <p style={note}>Pushing and pulling will stop until you connect again. Your repositories on GitHub are not changed.</p>
      <div style={buttons}>
        <button type="button" onClick={run} disabled={busy} style={{ ...solid, ...off(busy) }}>{busy ? 'Disconnecting…' : 'Yes, disconnect'}</button>
        <button type="button" onClick={() => setAsking(false)} disabled={busy} style={quiet}>Cancel</button>
      </div>
      <Problem text={error} />
    </div>
  )
}
