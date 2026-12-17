'use client'
import { useEffect, useState } from 'react'
import { useVisualEditLog } from '@/store/visual-edit-log'
import type { EditEntry } from '@/lib/visual-edit-log'

const none: EditEntry[] = []

/** "just now", "3 min ago", "2 h ago": enough to tell edits apart. */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000))
  return s < 45 ? 'just now' : s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : `${Math.round(s / 3600)} h ago`
}

/** What the person sees: the "Edits" button and, when open, every edit in plain words, newest first, each with its own Undo. Pure display. */
export function EditStackView({ entries, open, notice, onToggle, onUndo, t }: {
  entries: EditEntry[]; open: boolean; notice: { ok: boolean; text: string } | null
  onToggle: () => void; onUndo: (e: EditEntry) => void; t: (k: string) => string
}) {
  if (entries.length === 0) return null
  const newest = [...entries].reverse()
  return (
    <>
      <button type="button" onClick={onToggle} title={t('editsTitle')} aria-expanded={open} data-testid="edits-button"
        style={{ background: open ? 'var(--sg-soft)' : 'none', border: `1px solid ${open ? 'rgba(14,165,233,0.4)' : 'rgba(255,255,255,0.08)'}`, borderRadius: 5, color: open ? 'var(--app-accent)' : 'var(--app-text-3)', cursor: 'pointer', padding: '2px 8px', fontSize: 12, fontFamily: 'inherit' }}>
        {t('editsBtn')} ({entries.length})
      </button>
      {open && (
        <div role="dialog" aria-label={t('editsHeading')} data-testid="edits-list"
          style={{ position: 'absolute', top: 40, right: 12, width: 340, maxWidth: 'calc(100% - 24px)', maxHeight: '60%', overflowY: 'auto', zIndex: 40, background: 'var(--bg-surface, #0d1520)', border: '1px solid var(--brand-border-accent, var(--sg-soft))', borderRadius: 12, boxShadow: '0 14px 40px rgba(0,0,0,0.55)', padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <b style={{ flex: 1, fontSize: 12.5 }}>{t('editsHeading')}</b>
            <button type="button" onClick={() => onUndo(entries[entries.length - 1])} style={{ background: 'var(--brand-accent, var(--app-accent))', color: 'var(--app-on-solid)', border: 'none', borderRadius: 6, padding: '3px 9px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>{t('editsUndoLast')}</button>
            <button type="button" onClick={onToggle} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--app-text-3)', cursor: 'pointer', fontSize: 14, lineHeight: 1 }}>×</button>
          </div>
          {notice && <div role="status" style={{ fontSize: 11.5, lineHeight: 1.4, color: notice.ok ? 'var(--ide-green, var(--app-ok))' : 'var(--ide-amber, var(--app-warn))' }}>{notice.text}</div>}
          {newest.map(e => (
            <div key={e.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 0', borderTop: '1px solid var(--ide-border, var(--app-text-3))' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--ide-text, var(--app-text))', overflowWrap: 'anywhere' }}>{e.label}</div>
                <div style={{ fontSize: 10.5, color: 'var(--ide-text3, var(--app-text-3))', marginTop: 1 }}>{ago(e.at)} · {e.path}</div>
              </div>
              <button type="button" onClick={() => onUndo(e)} style={{ background: 'transparent', border: '1px solid var(--ide-border, rgba(255,255,255,0.15))', color: 'var(--ide-text2, var(--app-text-2))', borderRadius: 6, padding: '2px 8px', fontSize: 11.5, cursor: 'pointer', flexShrink: 0 }}>{t('editsUndo')}</button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/**
 * Connects the list to the store. `undo` does the work and answers 'ok' or why it did not (something changed the same spot since).
 */
export function VisualEditStack({ projectId, undo, t }: { projectId: string; undo: (e: EditEntry) => 'ok' | 'changed-since' | 'missing-file'; t: (k: string) => string }) {
  const entries = useVisualEditLog(s => s.byProject[projectId]) ?? none
  const open = useVisualEditLog(s => s.open)
  const setOpen = useVisualEditLog(s => s.setOpen)
  const ensure = useVisualEditLog(s => s.ensure)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { ensure(projectId) }, [ensure, projectId])
  useEffect(() => { if (entries.length === 0) setOpen(false) }, [entries.length, setOpen])
  useEffect(() => { if (!open) setNotice(null) }, [open])

  const run = (e: EditEntry) => {
    const r = undo(e)
    setNotice(r === 'ok' ? { ok: true, text: t('editsUndone') } : { ok: false, text: t(r === 'missing-file' ? 'editsGone' : 'editsChangedSince') })
  }
  return <EditStackView entries={entries} open={open} notice={notice} onToggle={() => setOpen(!open)} onUndo={run} t={t} />
}
