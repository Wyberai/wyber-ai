'use client'
// The built-in database: the owner's records on every device, with staff signing in by emailed code. Shown only where it is switched on.
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { useEditorStore } from '@/store/editor'

const card: CSSProperties = { padding: 12, borderRadius: 10, border: '1px solid var(--ide-border)', marginBottom: 10, color: 'var(--ide-text3)', lineHeight: 1.45 }
const main: CSSProperties = { padding: '8px 12px', borderRadius: 8, border: 0, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
const link: CSSProperties = { background: 'none', border: 0, padding: 0, color: 'var(--ide-text3)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12 }

export function AppCloudCard({ projectId, on }: { projectId: string; on: boolean }) {
  const [state, setState] = useState<{ owner: string; members: string[] } | null>(null)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/app-cloud?projectId=${encodeURIComponent(projectId)}`)
      setState(res.ok ? await res.json() : null)
    } catch { setState(null) }
  }, [projectId])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set only after the request answers
  useEffect(() => { load() }, [load])

  const run = async (action: string, extra: Record<string, string> = {}) => {
    setBusy(true); setProblem('')
    try {
      const res = await fetch('/api/projects/app-cloud', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, action, ...extra }) })
      const data = await res.json()
      if (!res.ok) { setProblem(data.error || 'That did not work. Nothing was changed.'); return }
      if (data.members) { setState(s => (s ? { ...s, members: data.members } : s)); setEmail(''); return }
      const store = useEditorStore.getState()
      store.pushCheckpoint(action === 'add' ? 'Before adding the database' : 'Before removing the database')
      const next: Record<string, unknown> = { ...store.files }
      for (const path of data.deleted as string[]) delete next[path]
      for (const [path, content] of Object.entries(data.written as Record<string, string>)) next[path] = { path, content, language: path.endsWith('.css') ? 'css' : 'typescript' }
      store.setFiles(next as never)
    } catch { setProblem('That did not work. Check your connection and try again.') }
    finally { setBusy(false) }
  }

  // Not the owner, or the database is not available here.
  if (!state) return null
  const addPerson = (e: FormEvent) => { e.preventDefault(); run('add-person', { email }) }

  return (
    <div style={card}>
      <strong style={{ color: 'var(--ide-text)', fontSize: 14 }}>Built-in database</strong>
      <p style={{ margin: '4px 0 10px' }}>You and your staff sign in with a code sent by email, and see the same records on every device. Nothing to set up.</p>
      {!on ? (
        <button type="button" style={main} disabled={busy} onClick={() => run('add')}>{busy ? 'Adding…' : 'Add it to my app'}</button>
      ) : (<>
        <p style={{ margin: '0 0 6px' }}>Who can sign in: <strong>{state.owner}</strong> (you)</p>
        {state.members.map(m => (
          <p key={m} style={{ margin: '0 0 4px', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ overflowWrap: 'anywhere' }}>{m}</span>
            <button type="button" style={link} disabled={busy} onClick={() => run('remove-person', { email: m })}>Remove</button>
          </p>
        ))}
        <form onSubmit={addPerson} style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Staff email" aria-label="Staff email"
            style={{ flex: 1, minWidth: 0, padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)' }} />
          <button type="submit" style={main} disabled={busy}>Add</button>
        </form>
        <p style={{ margin: '0 0 8px', fontSize: 12 }}>Publish to put it online. Changes made by others show when the app is opened again.</p>
        <button type="button" style={link} disabled={busy} onClick={() => run('remove')}>Take it out of my app</button>
      </>)}
      {problem && <p role="alert" style={{ margin: '8px 0 0', color: 'var(--app-warn)' }}>{problem}</p>}
    </div>
  )
}
