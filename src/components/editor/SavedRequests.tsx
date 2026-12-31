'use client'
// The person's saved requests above the chat box. Pressing one puts it in the box, unsent.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { readSaved, repeatedRequest, SAVED_KEY, withSaved } from '@/lib/saved-requests'

const CHANGED = 'wyber-saved-requests'
const read = () => { try { return readSaved(localStorage.getItem(SAVED_KEY)) } catch { return [] } }
const write = (list: string[]) => {
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); window.dispatchEvent(new Event(CHANGED)) } catch { /* not kept */ }
}
export const saveRequest = (text: string) => write(withSaved(read(), text))

export function SavedRequests({ onPick, asked = [] }: { onPick: (text: string) => void; asked?: string[] }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [list, setList] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const load = () => setList(read())
    load()
    window.addEventListener(CHANGED, load)
    return () => window.removeEventListener(CHANGED, load)
  }, [])
  const again = repeatedRequest(asked, list)
  if (!list.length && !again) return null
  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  return (
    <div style={{ margin: '6px 10px 0', fontSize: 12 }}>
      {list.length > 0 && <button type="button" style={button} aria-expanded={open} onClick={() => setOpen(o => !o)}>{t('savedTitle')} ({list.length})</button>}
      {again && <button type="button" style={{ ...button, marginLeft: list.length ? 6 : 0 }} title={again} onClick={() => saveRequest(again)}>{t('savedOffer')}</button>}
      {open && (
        <div style={{ maxHeight: 140, overflow: 'auto', marginTop: 4 }}>
          {list.map(text => (
            <div key={text} style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              <button type="button" style={{ ...button, flex: 1, minWidth: 0, textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={text} onClick={() => { onPick(text); setOpen(false) }}>{text}</button>
              <button type="button" style={button} aria-label={t('savedRemove')} title={t('savedRemove')} onClick={() => write(list.filter(s => s !== text))}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
