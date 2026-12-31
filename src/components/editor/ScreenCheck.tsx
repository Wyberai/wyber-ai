'use client'
// After a change, opens the app's screens in the preview and says what broke. It repairs nothing unasked: a fix is put in the
// chat box for the person to send, or, if they press "fix and check again", sent for up to FIX_ROUNDS changes. Off unless NEXT_PUBLIC_SCREEN_CHECK=on.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_PREVIEW_STRINGS } from '@/lib/i18n/dict/editor-preview'
import { useEditorStore } from '@/store/editor'
import { buildProbeFixPrompt, evaluateSnapshot, getProbeSpec, newIssues, WEBAPP_SPEC, type ProbeIssue } from '@/lib/verification/probe'
import { requestProbe } from '@/lib/verification/run-probe'
import { anotherRound, FIX_ROUNDS } from '@/lib/verification/fix-loop'

export const SCREEN_CHECK_ON = process.env.NEXT_PUBLIC_SCREEN_CHECK === 'on'

/** Time for the preview to rebuild after the change before it is pressed through. */
const SETTLE_MS = 6000

interface Result { screens: number; fresh: ProbeIssue[]; old: number; base: ProbeIssue[] | null }

// It is sent as the person's own message, so it names the check as the finder and drops the note about reply format.
const fixText = (issues: ProbeIssue[]) => buildProbeFixPrompt(issues).replace(/^I opened[^\n]*/, 'The screen check found these problems:').replace(/ Output each changed file[\s\S]*$/, '')

function openChat(event: string, text: string) {
  window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }))
  window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }))
  window.setTimeout(() => window.dispatchEvent(new CustomEvent(event, { detail: text })), 150)
}

export function ScreenCheck({ frame }: { frame: RefObject<HTMLIFrameElement | null> }) {
  const t = useT(EDITOR_PREVIEW_STRINGS)
  const isGenerating = useEditorStore(s => s.isGenerating)
  const project = useEditorStore(s => s.project)
  const [result, setResult] = useState<Result | null>(null)
  const wasGenerating = useRef(false)
  const last = useRef<{ project: string; issues: ProbeIssue[] } | null>(null)
  // A running "fix and check again": rounds left, what was broken, the files as they were when the fix was sent, and what was
  // already wrong before (base), so that what the fix failed to repair is not then counted as old.
  const loop = useRef<{ left: number; broken: number; base: ProbeIssue[] | null; files: unknown; sentAt: number; started: boolean } | null>(null)
  const [looping, setLooping] = useState(false)
  const end = useCallback(() => { loop.current = null; setLooping(false) }, [])

  const send = useCallback((issues: ProbeIssue[], left: number, base: ProbeIssue[] | null) => {
    loop.current = { left: left - 1, broken: issues.length, base, files: useEditorStore.getState().files, sentAt: Date.now(), started: false }
    setLooping(true); setResult(null)
    openChat('wyber:chat-prompt', fixText(issues))
    // The message was not sent (no credits, plan or ask-only mode): do not sit here saying it is fixing.
    const sent = loop.current
    window.setTimeout(() => { if (loop.current === sent && !sent.started) end() }, 15_000)
  }, [end])

  useEffect(() => {
    const finished = wasGenerating.current && !isGenerating
    wasGenerating.current = isGenerating
    if (isGenerating) {
      // A change that did not start at once was not ours (the person typed their own), so the loop is over.
      if (loop.current && !loop.current.started) { if (Date.now() - loop.current.sentAt < 5000) loop.current.started = true; else end() }
      setResult(null); return
    }
    if (!finished || !project?.id || project.project_type === 'mobile' || useEditorStore.getState().answeringOnly) return
    // A website may well be one page, so only a web app is faulted for having no menu.
    const spec = getProbeSpec(project.project_type) ?? { ...WEBAPP_SPEC, minNavTargets: 0 }
    const id = project.id
    const timer = window.setTimeout(async () => {
      const snapshot = await requestProbe(frame.current)
      // No answer means nothing was checked, so nothing is said.
      if (!snapshot?.views.length) return
      const issues = evaluateSnapshot(snapshot, spec)
      const run = loop.current?.started ? loop.current : null
      const before = run ? run.base : last.current?.project === id ? last.current.issues : null
      const fresh = newIssues(before, issues)
      if (run && anotherRound({ left: run.left, changed: useEditorStore.getState().files !== run.files, stillBroken: fresh.length, before: run.broken })) { send(fresh, run.left, run.base); return }
      if (run) end()
      last.current = { project: id, issues }
      setResult({ screens: snapshot.views.length, fresh, old: issues.length - fresh.length, base: before })
    }, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [isGenerating, project?.id, project?.project_type, frame, send, end])

  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  const panel = { position: 'absolute', left: 10, right: 10, top: 10, zIndex: 11, background: 'var(--app-surface)', border: '1px solid var(--ide-border)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--ide-text2)', maxHeight: 160, overflow: 'auto' } as const
  if (!result) return looping ? (
    <div role="status" style={panel}>
      {t('screenCheckLooping')} <button type="button" style={button} onClick={end}>{t('screenCheckStop')}</button>
    </div>
  ) : null
  return (
    <div role="status" style={panel}>
      <div>{(result.fresh.length ? t('screenCheckFound') : t('screenCheckClean')).replace('{n}', String(result.screens))}</div>
      {result.fresh.slice(0, 4).map((i, n) => <div key={n} style={{ marginTop: 3 }}>· {i.view}: {i.detail}</div>)}
      {result.old > 0 && <div style={{ marginTop: 3, color: 'var(--ide-text3)' }}>{t('screenCheckOld').replace('{n}', String(result.old))}</div>}
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {result.fresh.length > 0 && <button type="button" style={button} onClick={() => { openChat('wyber-fill-input', fixText(result.fresh)); setResult(null) }}>{t('screenCheckFix')}</button>}
        {result.fresh.length > 0 && <button type="button" style={button} onClick={() => send(result.fresh, FIX_ROUNDS, result.base)}>{t('screenCheckLoop')}</button>}
        <button type="button" style={button} onClick={() => setResult(null)}>{t('screenCheckClose')}</button>
      </div>
    </div>
  )
}
