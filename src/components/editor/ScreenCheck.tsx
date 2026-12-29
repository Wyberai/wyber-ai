'use client'
// After a change, opens the app's screens in the preview and says what broke. It repairs nothing by itself: a fix is only put in
// the chat box, for the person to send. Off unless NEXT_PUBLIC_SCREEN_CHECK=on.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_PREVIEW_STRINGS } from '@/lib/i18n/dict/editor-preview'
import { useEditorStore } from '@/store/editor'
import { buildProbeFixPrompt, evaluateSnapshot, getProbeSpec, newIssues, WEBAPP_SPEC, type ProbeIssue } from '@/lib/verification/probe'
import { requestProbe } from '@/lib/verification/run-probe'

export const SCREEN_CHECK_ON = process.env.NEXT_PUBLIC_SCREEN_CHECK === 'on'

/** Time for the preview to rebuild after the change before it is pressed through. */
const SETTLE_MS = 6000

interface Result { screens: number; fresh: ProbeIssue[]; old: number }

export function ScreenCheck({ frame }: { frame: RefObject<HTMLIFrameElement | null> }) {
  const t = useT(EDITOR_PREVIEW_STRINGS)
  const isGenerating = useEditorStore(s => s.isGenerating)
  const project = useEditorStore(s => s.project)
  const [result, setResult] = useState<Result | null>(null)
  const wasGenerating = useRef(false)
  const last = useRef<{ project: string; issues: ProbeIssue[] } | null>(null)

  useEffect(() => {
    const finished = wasGenerating.current && !isGenerating
    wasGenerating.current = isGenerating
    if (isGenerating) { setResult(null); return }
    if (!finished || !project?.id || project.project_type === 'mobile') return
    // A website may well be one page, so only a web app is faulted for having no menu.
    const spec = getProbeSpec(project.project_type) ?? { ...WEBAPP_SPEC, minNavTargets: 0 }
    const id = project.id
    const timer = window.setTimeout(async () => {
      const snapshot = await requestProbe(frame.current)
      // No answer means nothing was checked, so nothing is said.
      if (!snapshot?.views.length) return
      const issues = evaluateSnapshot(snapshot, spec)
      const before = last.current?.project === id ? last.current.issues : null
      const fresh = newIssues(before, issues)
      last.current = { project: id, issues }
      setResult({ screens: snapshot.views.length, fresh, old: issues.length - fresh.length })
    }, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [isGenerating, project?.id, project?.project_type, frame])

  if (!result) return null
  const fix = () => {
    window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }))
    window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }))
    // Without the instruction about reply format, which means nothing to the person reading it in the box.
    const prompt = buildProbeFixPrompt(result.fresh).replace(/ Output each changed file[\s\S]*$/, '')
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: prompt })), 150)
  }
  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  return (
    <div role="status" style={{ position: 'absolute', left: 10, right: 10, top: 10, zIndex: 11, background: 'var(--app-surface)', border: '1px solid var(--ide-border)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--ide-text2)', maxHeight: 160, overflow: 'auto' }}>
      <div>{(result.fresh.length ? t('screenCheckFound') : t('screenCheckClean')).replace('{n}', String(result.screens))}</div>
      {result.fresh.slice(0, 4).map((i, n) => <div key={n} style={{ marginTop: 3 }}>· {i.view}: {i.detail}</div>)}
      {result.old > 0 && <div style={{ marginTop: 3, color: 'var(--ide-text3)' }}>{t('screenCheckOld').replace('{n}', String(result.old))}</div>}
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {result.fresh.length > 0 && <button type="button" style={button} onClick={() => { fix(); setResult(null) }}>{t('screenCheckFix')}</button>}
        <button type="button" style={button} onClick={() => setResult(null)}>{t('screenCheckClose')}</button>
      </div>
    </div>
  )
}
