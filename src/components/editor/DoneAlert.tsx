'use client'
// While a build runs, offers to say when it is done. The browser asks the person; nothing is turned on for them.
import { useEffect, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'

export function DoneAlert() {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const isGenerating = useEditorStore(s => s.isGenerating)
  const [ask, setAsk] = useState(false)
  useEffect(() => { setAsk(typeof Notification !== 'undefined' && Notification.permission === 'default') }, [isGenerating])
  if (!isGenerating || !ask) return null
  return (
    <div style={{ margin: '6px 10px 0' }}>
      <button type="button" onClick={() => { void Notification.requestPermission().finally(() => setAsk(false)) }}
        style={{ background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' }}>
        {t('alertWhenDone')}
      </button>
    </div>
  )
}
