'use client'
// "Check it against what I asked": shown after a change, runs only when pressed, and only reports.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { useEditorStore } from '@/store/editor'

export const ASKED_CHECK_ON = process.env.NEXT_PUBLIC_ASKED_CHECK === 'on'

export function AskedCheck({ onFix }: { onFix: (text: string) => void }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const turn = useEditorStore(s => s.generationTurnSeq)
  const busy = useEditorStore(s => s.isGenerating)
  const request = useEditorStore(s => [...s.messages].reverse().find(m => m.role === 'user')?.content ?? '')
  const [state, setState] = useState<{ busy?: boolean; error?: string; missing?: string[]; partial?: boolean }>({})
  useEffect(() => setState({}), [turn, busy])
  if (busy || !turn || !request) return null

  const run = async () => {
    setState({ busy: true })
    try {
      const res = await fetch('/api/review-asked', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request, files: useEditorStore.getState().files }) })
      const data = await res.json().catch(() => ({}))
      setState(res.ok ? data : { error: data.error || t('askedFailed') })
    } catch { setState({ error: t('askedFailed') }) }
  }

  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  return (
    <div role="status" style={{ margin: '6px 10px 0', fontSize: 12, color: 'var(--ide-text2)' }}>
      {!state.missing && <button type="button" style={button} disabled={state.busy} onClick={run}>{state.busy ? t('askedChecking') : t('askedButton')}</button>}
      {state.error && <div style={{ marginTop: 4 }}>{state.error}</div>}
      {state.missing && (
        <>
          <div>{state.missing.length ? t('askedMissing') : t('askedNothing')}</div>
          {state.missing.map(m => <div key={m} style={{ marginTop: 3 }}>· {m}</div>)}
          {state.partial && <div style={{ marginTop: 3, color: 'var(--ide-text3)' }}>{t('askedPartial')}</div>}
          {state.missing.length > 0 && <button type="button" style={{ ...button, marginTop: 6 }} onClick={() => { onFix(`Add what is still missing:\n${state.missing!.map(m => `- ${m}`).join('\n')}`); setState({}) }}>{t('askedFix')}</button>}
        </>
      )}
    </div>
  )
}
