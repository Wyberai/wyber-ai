'use client'
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { useEditorStore } from '@/store/editor'
import { draftKey, startDraft, discardDraft, type Draft } from '@/lib/draft'

/** "Try something": remember the app as it is, change it freely, then keep the result or go back. Code only, not the app's data. */
export function DraftBar({ projectId, busy }: { projectId: string; busy: boolean }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)

  // Also read again when a save that began before a panel switch finishes after it.
  useEffect(() => {
    const read = () => { try { setDraft(JSON.parse(localStorage.getItem(draftKey(projectId)) ?? 'null')) } catch { setDraft(null) } }
    read()
    window.addEventListener('wyber-draft', read)
    return () => window.removeEventListener('wyber-draft', read)
  }, [projectId])

  const remember = (next: Draft | null) => {
    setDraft(next)
    try { if (next) localStorage.setItem(draftKey(projectId), JSON.stringify(next)); else localStorage.removeItem(draftKey(projectId)); window.dispatchEvent(new Event('wyber-draft')) } catch { /* kept for this visit only */ }
  }

  const run = async (task: () => Promise<void>) => {
    if (working || busy) return
    setWorking(true); setNote('')
    try { await task() } catch (e) { setNote(e instanceof Error ? e.message : t('draftFailed')) } finally { setWorking(false) }
  }

  const files = () => useEditorStore.getState().files as Record<string, { content?: string }>
  const button = { padding: '3px 10px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, fontWeight: 600 } as const

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid var(--ide-border)', flex: '1 1 auto', fontSize: 12, color: 'var(--ide-text3)', flexShrink: 0 }}>
      {draft ? (
        <>
          <span style={{ color: 'var(--app-accent)', fontWeight: 700 }}>{t('draftTrying')}</span>
          <button type="button" style={button} disabled={working || busy} onClick={() => { remember(null); setNote(t('draftKept')) }}>{t('draftKeep')}</button>
          <button type="button" style={button} disabled={working || busy} onClick={() => run(async () => {
            if (!window.confirm(t('draftConfirm'))) return
            await discardDraft(projectId, draft, files())
            remember(null); setNote(t('draftBack'))
          })}>{t('draftThrow')}</button>
        </>
      ) : (
        <button type="button" style={button} disabled={working || busy} title={t('draftTryTooltip')} onClick={() => run(async () => { remember(await startDraft(projectId, files())) })}>{t('draftTry')}</button>
      )}
      {note && <span role="status">{note}</span>}
    </div>
  )
}
