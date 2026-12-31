'use client'
// The app's server code: read it, install it, and choose when it runs. Off unless NEXT_PUBLIC_APP_FUNCTIONS=on.
import { useState } from 'react'

export const APP_FUNCTIONS_ON = process.env.NEXT_PUBLIC_APP_FUNCTIONS === 'on'

export function ServerFunctions({ projectId }: { projectId: string }) {
  const [list, setList] = useState<{ name: string; source: string }[] | null>(null)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)

  const call = async (body?: Record<string, string>) => {
    const res = await fetch(`/api/projects/${projectId}/server-functions`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'That did not work.')
    return data
  }
  const run = async (body: Record<string, string> | undefined, done: string, warn?: string) => {
    if (busy || (warn && !window.confirm(warn))) return
    setBusy(true); setSaid('')
    try {
      const data = await call(body)
      if (!body) setList(data.functions)
      setSaid(done)
    } catch (e) {
      setSaid(e instanceof Error ? e.message : 'That did not work.')
    } finally { setBusy(false) }
  }

  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  return (
    <div style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" style={button} disabled={busy} onClick={() => run(undefined, '')}>Server code</button>
      {list && !list.length && <div style={{ marginTop: 6 }}>This app has no server code. Ask in the chat for a timed job, or for something to happen when a record is added.</div>}
      {list?.map(f => (
        <div key={f.name} style={{ marginTop: 10 }}>
          <strong>{f.name}</strong>
          <details><summary style={{ cursor: 'pointer' }}>Read the code</summary><pre style={{ maxHeight: 200, overflow: 'auto', fontSize: 11 }}>{f.source}</pre></details>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            <button type="button" style={button} disabled={busy} onClick={() => run({ action: 'install', name: f.name }, 'Installed.', `Install ${f.name} into your Supabase project? It runs with access to your data.`)}>Install</button>
            {(['hourly', 'daily', 'weekly'] as const).map(every => (
              <button key={every} type="button" style={button} disabled={busy} onClick={() => run({ action: 'schedule', name: f.name, every }, `Set to run ${every}.`, `Run ${f.name} ${every}?`)}>Run {every}</button>
            ))}
            <button type="button" style={button} disabled={busy} onClick={() => run({ action: 'unschedule', name: f.name }, 'Timer removed.')}>Stop timer</button>
            <button type="button" style={button} disabled={busy} onClick={() => { const table = window.prompt('Run when a row is added to which table?'); if (table) void run({ action: 'on-new-row', name: f.name, table }, `Runs when ${table} gets a new row.`) }}>Run on new row</button>
            <button type="button" style={button} disabled={busy} onClick={() => run({ action: 'stop-new-row', name: f.name }, 'No longer runs on new rows.')}>Stop on new row</button>
          </div>
        </div>
      ))}
      {said && <div role="status" style={{ marginTop: 6 }}>{said}</div>}
    </div>
  )
}
