'use client'
import { useCallback, useEffect, useState } from 'react'
import { ago } from '@/lib/app-problems'
import { plural } from '@/lib/plural'
import type { RestorePlan } from '@/lib/data-snapshot/engine'
import type { SnapshotInfo } from '@/lib/data-snapshot/store'

// Data snapshots for the project's own Supabase database: take one, restore one (with a preview and a way back), delete one,
// and where to find Supabase's own point-in-time recovery. Talks to /api/data-snapshots.

const card = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10 } as const
const btn = { padding: '4px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' } as const
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const

interface Listing { connected: boolean; ref: string | null; pitr: boolean | null; daily: boolean; snapshots: SnapshotInfo[] }
interface PlanView { plan: RestorePlan; takenAt: string; label: string; skipped: { name: string; reason: string }[] }

const reasonLabel = (r: SnapshotInfo['reason']) => (r === 'before-restore' ? 'Before a restore' : r === 'before-change' ? 'Before a change' : r === 'daily' ? 'Daily' : 'Yours')
const size = (b: number) => (b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`)

async function call(body: Record<string, unknown>) {
  const res = await fetch('/api/data-snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  return { ok: res.ok && json.ok !== false, json }
}

export function DataSnapshots({ projectId }: { projectId: string }) {
  const [list, setList] = useState<Listing | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [savingDaily, setSavingDaily] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [preview, setPreview] = useState<(PlanView & { id: string }) | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/data-snapshots?projectId=${encodeURIComponent(projectId)}`)
      if (!res.ok) { setLoadFailed(true); return }
      setList(await res.json()); setLoadFailed(false)
    } catch { setLoadFailed(true) }
  }, [projectId])
  useEffect(() => { if (projectId) void load() }, [projectId, load])

  const take = async () => {
    setBusy('take'); setMessage(null)
    const r = await call({ projectId, action: 'create', label: label.trim() })
    setBusy(null)
    if (!r.ok) { setMessage({ ok: false, text: r.json.error || 'Could not take the snapshot. Nothing was changed.' }); return }
    const skipped: { name: string; reason: string }[] = r.json.skipped ?? []
    setLabel('')
    setMessage({ ok: true, text: `Saved ${plural(r.json.snapshot.rows, 'row')} from ${plural(r.json.snapshot.tables, 'table')}.${skipped.length ? ` Left out: ${skipped.map(s => `${s.name} (${s.reason})`).join('; ')}.` : ''}` })
    void load()
  }
  const open = async (id: string) => {
    setBusy(id); setMessage(null)
    const r = await call({ projectId, action: 'plan', snapshotId: id })
    setBusy(null)
    if (!r.ok) { setMessage({ ok: false, text: r.json.error || 'Could not read that snapshot.' }); return }
    setPreview({ id, plan: r.json.plan, takenAt: r.json.takenAt, label: r.json.label, skipped: r.json.skipped ?? [] })
  }
  const restore = async () => {
    if (!preview) return
    setBusy('restore'); setMessage(null)
    const r = await call({ projectId, action: 'restore', snapshotId: preview.id, confirm: true })
    setBusy(null); setPreview(null)
    setMessage(r.ok
      ? { ok: true, text: `${r.json.message} Your data from just before is saved as a snapshot, in case you want it back.` }
      : { ok: false, text: r.json.message || r.json.error || 'The restore did not happen. Your data was left as it was.' })
    void load()
  }
  const setDaily = async (enabled: boolean) => {
    setSavingDaily(true)
    setList(l => (l ? { ...l, daily: enabled } : l))
    const r = await call({ projectId, action: 'daily', enabled })
    setSavingDaily(false)
    if (!r.ok) { setMessage({ ok: false, text: 'Could not change that setting.' }); void load() }
  }
  const remove = async (id: string) => {
    setBusy(id)
    const r = await call({ projectId, action: 'delete', snapshotId: id })
    setBusy(null)
    if (!r.ok) setMessage({ ok: false, text: 'Could not delete that snapshot.' })
    void load()
  }

  if (!list && !loadFailed) return null
  const pitrUrl = list?.ref ? `https://supabase.com/dashboard/project/${encodeURIComponent(list.ref)}/database/backups/pitr` : 'https://supabase.com/docs/guides/platform/backups'

  return (
    <section aria-label="Data snapshots" style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b style={{ fontSize: 13 }}>Data snapshots</b>
      {loadFailed && !list && <div style={note}>Could not load your snapshots just now.</div>}
      {list && !list.connected && <div style={note}>Snapshots need the full Supabase connection. Press <b>Connect with Supabase</b> to allow it.</div>}
      {list?.connected && (
        <>
          <div style={note}>A copy of every table in your app&apos;s database. Restoring puts the data back as it was, after saving what is there now so you can undo it. Your newest 20 are kept.</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={label} onChange={e => setLabel(e.target.value)} maxLength={80} placeholder="Name it (optional), e.g. before the sale" aria-label="Snapshot name"
              style={{ flex: 1, minWidth: 0, padding: '5px 8px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 12 }} />
            <button type="button" style={{ ...btn, background: 'var(--app-accent)', color: 'var(--app-on-solid)', border: 'none' }} disabled={busy !== null} onClick={() => void take()}>{busy === 'take' ? 'Saving…' : 'Take a snapshot'}</button>
          </div>
          <label style={{ ...note, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={list.daily} disabled={savingDaily} onChange={e => void setDaily(e.target.checked)} />Also take one automatically every day</label>
          {message && <div role="status" style={{ ...note, color: message.ok ? 'var(--app-ok)' : 'var(--app-bad)' }}>{message.text}</div>}
          {list.snapshots.length === 0 && <div style={note}>No snapshots yet.</div>}
          {list.snapshots.map(s => (
            <div key={s.id} style={{ borderTop: '1px solid var(--ide-border)', paddingTop: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                <b style={{ fontSize: 12.5, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label || 'Snapshot'}</b>
                <span style={note}>{ago(s.createdAt)}</span>
              </div>
              <div style={note}>{reasonLabel(s.reason)} · {plural(s.tables, 'table')} · {plural(s.rows, 'row')} · {size(s.bytes)}{s.skipped ? ` · ${s.skipped} left out` : ''}</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button type="button" style={btn} disabled={busy !== null} onClick={() => void open(s.id)}>{busy === s.id ? 'Checking…' : 'Restore…'}</button>
                <button type="button" style={btn} disabled={busy !== null} onClick={() => void remove(s.id)}>Delete</button>
              </div>
            </div>
          ))}
          {preview && (
            <div role="dialog" aria-label="Restore preview" style={{ ...card, background: 'rgba(14,165,233,0.05)' }}>
              <b style={{ fontSize: 12.5 }}>Restore “{preview.label || 'Snapshot'}” from {ago(preview.takenAt)}?</b>
              <div style={{ margin: '6px 0' }}>
                {preview.plan.lines.map(l => (
                  <div key={l.table} style={{ display: 'flex', gap: 8, fontSize: 12 }}>
                    <code style={{ flex: 1 }}>{l.table}</code>
                    {l.action === 'replace' ? <span>{plural(l.now, 'row')} now → {plural(l.inSnapshot, 'row')}</span> : <span style={{ color: 'var(--app-warn)' }}>left out (table is gone)</span>}
                  </div>
                ))}
              </div>
              {preview.plan.warnings.map((w, i) => <div key={i} style={{ ...note, color: 'var(--app-warn)' }}>{w}</div>)}
              {preview.plan.problems.map((p, i) => <div key={i} style={{ ...note, color: 'var(--app-bad)' }}>{p}</div>)}
              {preview.skipped.length > 0 && <div style={{ ...note, color: 'var(--app-warn)' }}>Not in this snapshot: {preview.skipped.map(s => s.name).join(', ')}.</div>}
              <div style={note}>Your data as it is now is saved first, as “Before restoring…”. The swap either fully happens or does not happen at all.</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button type="button" style={{ ...btn, background: preview.plan.ok ? 'var(--app-bad)' : undefined, color: preview.plan.ok ? 'var(--app-on-solid)' : undefined, border: preview.plan.ok ? 'none' : btn.border }} disabled={!preview.plan.ok || busy !== null} onClick={() => void restore()}>{busy === 'restore' ? 'Restoring…' : 'Restore this data'}</button>
                <button type="button" style={btn} disabled={busy === 'restore'} onClick={() => setPreview(null)}>Cancel</button>
              </div>
            </div>
          )}
          <div style={{ ...note, borderTop: '1px solid var(--ide-border)', paddingTop: 8 }}>
            {list.pitr === true && <>Point-in-time recovery is <b>on</b> for this database, so Supabase can also take it back to any moment. </>}
            {list.pitr === false && <>Point-in-time recovery is <b>off</b>. Supabase sells it as a paid add-on; snapshots above work without it. </>}
            {list.pitr === null && <>Supabase also offers point-in-time recovery as a paid add-on. </>}
            <a href={pitrUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent, var(--app-accent))' }}>{list.pitr ? 'Open recovery in Supabase' : 'See backups in Supabase'}</a>
          </div>
        </>
      )}
    </section>
  )
}
