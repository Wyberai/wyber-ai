'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { useChangeReview } from '@/store/change-review'
import { changedFiles, hunksBetween, totals, type FileChange, type Hunk } from '@/lib/change-review'
import { isProtected, protectedPatterns } from '@/lib/protected-files'

/**
 * After an AI build: what it changed, file by file and change by change, with Keep and Undo for each.
 * Changes are already applied and saved; Undo puts the earlier text back and checks that it really is back.
 * It reads the editor's files and never touches how builds work.
 */
export function ChangeReview() {
  const isGenerating = useEditorStore(s => s.isGenerating)
  const files = useEditorStore(s => s.files)
  const projectId = useEditorStore(s => s.project?.id)
  const knowledge = useEditorStore(s => s.knowledge)
  const { base, open, selected, busy, notice, capture, restore, clear, setOpen, select, dismissNotice, keepFile, keepAll, undoFile, undoAll } = useChangeReview()

  // The first build of a review remembers how every file was before it began.
  useEffect(() => {
    if (!projectId) return
    if (isGenerating) capture(projectId, useEditorStore.getState().files)
  }, [isGenerating, projectId, capture])
  useEffect(() => { if (projectId) restore(projectId) }, [projectId, restore])
  // Another project: forget this review.
  const owner = useChangeReview(s => s.projectId)
  useEffect(() => { if (projectId && owner && owner !== projectId) clear() }, [projectId, owner, clear])

  const changes = useMemo(() => (base ? changedFiles(base, files) : []), [base, files])
  // Optional: open the review by itself when a build finishes with changes. Remembered in this browser.
  const [autoOpen, setAutoOpen] = useState(false)
  useEffect(() => { try { setAutoOpen(localStorage.getItem('wyber:review-auto-open') === '1') } catch { /* off */ } }, [])
  const wasGenerating = useRef(false)
  useEffect(() => {
    if (wasGenerating.current && !isGenerating && autoOpen && changes.length > 0) { select(changes[0].path); setOpen(true) }
    wasGenerating.current = isGenerating
  }, [isGenerating, autoOpen, changes, select, setOpen])
  const toggleAuto = (v: boolean) => { setAutoOpen(v); try { localStorage.setItem('wyber:review-auto-open', v ? '1' : '0') } catch { /* not saved */ } }
  // Everything resolved (kept, undone, or put back by hand): the review ends.
  useEffect(() => { if (base && !isGenerating && changes.length === 0) clear() }, [base, isGenerating, changes.length, clear])

  const locks = useMemo(() => protectedPatterns(knowledge), [knowledge])
  if (isGenerating || (!changes.length && !notice)) return null
  const sum = totals(changes)
  const current = changes.find(c => c.path === selected) ?? changes[0]

  return (
    <>
      <div role="region" aria-label="Review changes" style={{ position: 'fixed', left: '50%', bottom: 14, transform: 'translateX(-50%)', zIndex: 10001, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12, background: '#0d141e', border: '1px solid rgba(150,190,235,.3)', boxShadow: '0 12px 40px rgba(0,0,0,.5)', color: '#e8eef7', fontSize: 12.5, maxWidth: 'calc(100vw - 24px)' }}>
        {changes.length > 0 ? (
          <>
            <span><b>{sum.files}</b> file{sum.files === 1 ? '' : 's'} changed <span style={{ color: '#4ade80' }}>+{sum.additions}</span> <span style={{ color: '#f87171' }}>−{sum.deletions}</span></span>
            <button type="button" onClick={() => { select(changes[0].path); setOpen(true) }} style={btn(true)}>Review</button>
            <button type="button" onClick={keepAll} style={btn(false)} title="Accept everything the build changed">Keep all</button>
            <button type="button" disabled={busy} onClick={() => void undoAll()} style={btn(false)} title="Put every changed file back as it was before the build">{busy ? 'Working…' : 'Undo all'}</button>
          </>
        ) : null}
        {notice ? (
          <span role="status" style={{ color: notice.ok ? '#86efac' : '#fca5a5' }}>{notice.text} <button type="button" onClick={dismissNotice} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>×</button></span>
        ) : null}
      </div>
      {open && current ? (
        <div role="dialog" aria-modal="true" aria-label="Review changes" style={{ position: 'fixed', inset: 0, zIndex: 10002, background: 'rgba(3,6,10,.72)', display: 'flex', justifyContent: 'center', alignItems: 'stretch', padding: 24 }} onClick={e => { if (e.target === e.currentTarget) setOpen(false) }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: 'min(1100px, 100%)', background: '#05080d', border: '1px solid rgba(150,190,235,.28)', borderRadius: 14, overflow: 'hidden', color: '#e8eef7' }}>
            <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderBottom: '1px solid rgba(150,190,235,.2)' }}>
              <b style={{ fontSize: 14 }}>Review changes</b>
              <span style={{ fontSize: 12, color: '#9aa8bb' }}>{sum.files} file{sum.files === 1 ? '' : 's'} · <span style={{ color: '#4ade80' }}>+{sum.additions}</span> <span style={{ color: '#f87171' }}>−{sum.deletions}</span></span>
              <span style={{ flex: 1 }} />
              <label style={{ fontSize: 12, color: '#9aa8bb', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={autoOpen} onChange={e => toggleAuto(e.target.checked)} />Open after every build</label>
              <button type="button" onClick={keepAll} style={btn(false)}>Keep all</button>
              <button type="button" disabled={busy} onClick={() => void undoAll()} style={btn(false)}>Undo all</button>
              <button type="button" onClick={() => setOpen(false)} style={btn(true)}>Close</button>
            </header>
            {notice ? <div role="status" style={{ padding: '6px 14px', fontSize: 12, background: notice.ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.14)', color: notice.ok ? '#86efac' : '#fca5a5' }}>{notice.text}</div> : null}
            <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
              <nav aria-label="Changed files" style={{ width: 280, flexShrink: 0, overflow: 'auto', borderRight: '1px solid rgba(150,190,235,.2)' }}>
                {changes.map(c => (
                  <button key={c.path} type="button" onClick={() => select(c.path)} aria-current={c.path === current.path ? 'true' : undefined}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '7px 12px', border: 'none', borderLeft: `2px solid ${c.path === current.path ? '#38bdf8' : 'transparent'}`, background: c.path === current.path ? 'rgba(56,189,248,.08)' : 'transparent', color: '#e8eef7', cursor: 'pointer', fontSize: 12 }}>
                    <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{statusMark(c)} {c.path.split('/').pop()}{isProtected(c.path, locks) ? ' 🔒' : ''}</span>
                    <span style={{ fontSize: 11, color: '#8797ab' }}>{c.path} · <span style={{ color: '#4ade80' }}>+{c.additions}</span> <span style={{ color: '#f87171' }}>−{c.deletions}</span></span>
                  </button>
                ))}
              </nav>
              <FileView change={current} locked={isProtected(current.path, locks)} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

const statusMark = (c: FileChange) => (c.status === 'added' ? '＋' : c.status === 'deleted' ? '－' : '•')
const btn = (primary: boolean): React.CSSProperties => ({ padding: '4px 11px', borderRadius: 7, border: primary ? 'none' : '1px solid rgba(232,238,247,.3)', background: primary ? '#38bdf8' : 'transparent', color: primary ? '#03111c' : '#e8eef7', fontSize: 12, fontWeight: 700, cursor: 'pointer' })

function FileView({ change, locked }: { change: FileChange; locked: boolean }) {
  const base = useChangeReview(s => s.base)
  const busy = useChangeReview(s => s.busy)
  const { keepFile, undoFile, keepHunkAt, undoHunkAt } = useChangeReview.getState()
  const content = useEditorStore(s => s.files[change.path]?.content)
  const before = base?.[change.path]
  const hunks = useMemo(() => (change.status === 'modified' && before !== undefined && content !== undefined ? hunksBetween(before, content) : []), [change.status, before, content])
  const lines = useMemo(() => (content ?? '').split('\n'), [content])

  return (
    <section aria-label={`Changes in ${change.path}`} style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <b style={{ fontSize: 13, fontFamily: 'monospace' }}>{change.path}</b>
        {locked ? <span title="This file is locked: builds were told not to change it" style={{ fontSize: 11, color: '#fbbf24' }}>🔒 locked file</span> : null}
        <span style={{ flex: 1 }} />
        <button type="button" onClick={() => keepFile(change.path)} style={btn(false)}>Keep file</button>
        <button type="button" disabled={busy} onClick={() => void undoFile(change.path)} style={btn(false)}>{change.status === 'added' ? 'Remove file' : change.status === 'deleted' ? 'Restore file' : 'Undo file'}</button>
      </div>
      {change.status === 'modified' ? hunks.map(h => <HunkView key={h.id} hunk={h} lines={lines} busy={busy} onKeep={() => keepHunkAt(change.path, h.id)} onUndo={() => void undoHunkAt(change.path, h.id)} />) : (
        <pre style={pre}>{change.status === 'added' ? (content ?? '').split('\n').slice(0, 400).map((l, i) => <Line key={i} kind="add" n={i + 1} text={l} />) : (before ?? '').split('\n').slice(0, 400).map((l, i) => <Line key={i} kind="del" n={i + 1} text={l} />)}</pre>
      )}
    </section>
  )
}

const pre: React.CSSProperties = { margin: 0, padding: 0, fontFamily: "'JetBrains Mono', monospace", fontSize: 12, lineHeight: 1.55, overflow: 'auto', border: '1px solid rgba(150,190,235,.18)', borderRadius: 8, background: '#0a0f16' }

function Line({ kind, n, text }: { kind: 'add' | 'del' | 'ctx'; n: number | null; text: string }) {
  const bg = kind === 'add' ? 'rgba(34,197,94,.14)' : kind === 'del' ? 'rgba(239,68,68,.14)' : 'transparent'
  return (
    <div style={{ display: 'flex', background: bg, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
      <span aria-hidden style={{ width: 44, flexShrink: 0, textAlign: 'right', paddingRight: 8, color: '#5b6b80', userSelect: 'none' }}>{n ?? ''}</span>
      <span aria-hidden style={{ width: 14, flexShrink: 0, color: kind === 'add' ? '#4ade80' : kind === 'del' ? '#f87171' : '#5b6b80' }}>{kind === 'add' ? '+' : kind === 'del' ? '−' : ' '}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{text || ' '}</span>
    </div>
  )
}

function HunkView({ hunk, lines, busy, onKeep, onUndo }: { hunk: Hunk; lines: string[]; busy: boolean; onKeep: () => void; onUndo: () => void }) {
  const CTX = 2
  const topStart = Math.max(0, hunk.newStart - CTX)
  const before = lines.slice(topStart, hunk.newStart)
  const after = lines.slice(hunk.newStart + hunk.newLines.length, hunk.newStart + hunk.newLines.length + CTX)
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0 4px', fontSize: 11, color: '#8797ab' }}>
        <span>Line {hunk.newStart + 1}{hunk.newLines.length > 1 ? `–${hunk.newStart + hunk.newLines.length}` : ''}</span>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onKeep} style={btn(false)}>Keep</button>
        <button type="button" disabled={busy} onClick={onUndo} style={btn(false)}>Undo</button>
      </div>
      <pre style={pre}>
        {before.map((l, i) => <Line key={'b' + i} kind="ctx" n={topStart + i + 1} text={l} />)}
        {hunk.oldLines.map((l, i) => <Line key={'d' + i} kind="del" n={null} text={l} />)}
        {hunk.newLines.map((l, i) => <Line key={'a' + i} kind="add" n={hunk.newStart + i + 1} text={l} />)}
        {after.map((l, i) => <Line key={'c' + i} kind="ctx" n={hunk.newStart + hunk.newLines.length + i + 1} text={l} />)}
      </pre>
    </div>
  )
}
