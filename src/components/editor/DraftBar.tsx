'use client'
import { useEffect, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { draftKey, startDraft, discardDraft, type Draft } from '@/lib/draft'

/** "Try something": remember the app as it is, change it freely, then keep the result or go back. Code only, not the app's data. */
export function DraftBar({ projectId, busy }: { projectId: string; busy: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    try { setDraft(JSON.parse(localStorage.getItem(draftKey(projectId)) ?? 'null')) } catch { setDraft(null) }
  }, [projectId])

  const remember = (next: Draft | null) => {
    setDraft(next)
    try { if (next) localStorage.setItem(draftKey(projectId), JSON.stringify(next)); else localStorage.removeItem(draftKey(projectId)) } catch { /* kept for this visit only */ }
  }

  const run = async (task: () => Promise<void>) => {
    if (working || busy) return
    setWorking(true); setNote('')
    try { await task() } catch (e) { setNote(e instanceof Error ? e.message : 'That did not work.') } finally { setWorking(false) }
  }

  const files = () => useEditorStore.getState().files as Record<string, { content?: string }>
  const button = { padding: '3px 10px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, fontWeight: 600 } as const

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text3)', flexShrink: 0 }}>
      {draft ? (
        <>
          <span style={{ color: 'var(--app-accent)', fontWeight: 700 }}>Trying something</span>
          <button type="button" style={button} disabled={working || busy} onClick={() => { remember(null); setNote('Kept.') }}>Keep it</button>
          <button type="button" style={button} disabled={working || busy} onClick={() => run(async () => {
            if (!window.confirm('Go back to how the app was when you started trying? The current version is saved in History first. The app\'s data is not changed back.')) return
            await discardDraft(projectId, draft, files())
            remember(null); setNote('Back to how it was.')
          })}>Throw it away</button>
        </>
      ) : (
        <button type="button" style={button} disabled={working || busy} title="Try a change, then keep it or go back" onClick={() => run(async () => { remember(await startDraft(projectId, files())) })}>Try something</button>
      )}
      {note && <span role="status">{note}</span>}
    </div>
  )
}
