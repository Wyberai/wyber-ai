'use client'
// "Always keep": words that must stay in the app. If a change drops one, it is named here with a button that asks for it back.
import { useEffect, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { MAX_KEPT, missingKept, mustKeepKey, readKept } from '@/lib/must-keep'

export function MustKeep({ onFix, showControls = true }: { onFix: (text: string) => void; showControls?: boolean }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const projectId = useEditorStore(s => s.project?.id)
  const files = useEditorStore(s => s.files)
  const built = useEditorStore(s => s.hasGeneratedFiles)
  const isGenerating = useEditorStore(s => s.isGenerating)
  const [kept, setKept] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  useEffect(() => {
    if (!projectId) return
    try { setKept(readKept(localStorage.getItem(mustKeepKey(projectId)))) } catch { setKept([]) }
  }, [projectId])
  if (!projectId || !built) return null
  const save = (list: string[]) => {
    setKept(list)
    try { localStorage.setItem(mustKeepKey(projectId), JSON.stringify(list)) } catch { /* not kept */ }
  }
  const add = () => {
    const words = text.trim()
    if (words && !kept.includes(words)) save([...kept, words].slice(0, MAX_KEPT))
    setText('')
  }
  const gone = isGenerating ? [] : missingKept(files as Record<string, unknown>, kept)
  if (!showControls && !gone.length) return null
  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  return (
    <div style={{ margin: '6px 10px 0', fontSize: 12, color: 'var(--ide-text2)' }}>
      {showControls && <button type="button" style={button} aria-expanded={open} onClick={() => setOpen(o => !o)}>{t('keepTitle')}{kept.length ? ` (${kept.length})` : ''}</button>}
      {gone.length > 0 && (
        <div role="status" style={{ marginTop: 4, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', color: 'var(--status-warn, #b45309)' }}>
          <span>{t('keepMissing')} {gone.map(g => `“${g}”`).join(', ')}</span>
          <button type="button" style={button} onClick={() => onFix(`Put these back exactly as written, where they were: ${gone.map(g => `"${g}"`).join(', ')}`)}>{t('keepFix')}</button>
        </div>
      )}
      {showControls && open && (
        <div style={{ marginTop: 4 }}>
          <div style={{ color: 'var(--ide-text3)' }}>{t('keepHint')}</div>
          {kept.map(k => (
            <div key={k} style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center' }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k}</span>
              <button type="button" style={button} aria-label={t('savedRemove')} title={t('savedRemove')} onClick={() => save(kept.filter(x => x !== k))}>×</button>
            </div>
          ))}
          <form style={{ display: 'flex', gap: 6, marginTop: 4 }} onSubmit={e => { e.preventDefault(); add() }}>
            <input value={text} onChange={e => setText(e.target.value)} maxLength={200} aria-label={t('keepHint')} style={{ flex: 1, minWidth: 0, background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text)', fontSize: 12, padding: '3px 8px' }} />
            <button type="submit" style={button}>{t('keepAdd')}</button>
          </form>
        </div>
      )}
    </div>
  )
}
