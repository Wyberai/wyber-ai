'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ago, headline, openCount, toProblems, type Problem, type ProblemRow } from '@/lib/app-problems'

// "Problems": the last 7 days of what went wrong on the published app, read or not. Visitor script errors (with Fix it, which is a normal
// priced chat edit, as in the banner), the app not answering (with a link to open it), and the app coming back. Fed by /api/app-errors?all=1.

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const
const small = { padding: '4px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' } as const
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const

async function markRead(id: string) {
  await fetch('/api/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {})
}

export function ProblemsList({ projectId }: { projectId: string }) {
  const [rows, setRows] = useState<ProblemRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!projectId) return
    try {
      const res = await fetch(`/api/app-errors?projectId=${encodeURIComponent(projectId)}&all=1`)
      if (!res.ok) { setFailed(true); return }
      const data = await res.json()
      setRows(Array.isArray(data.errors) ? data.errors : [])
      setFailed(false)
    } catch { setFailed(true) }
  }, [projectId])

  useEffect(() => {
    load()
    const id = setInterval(load, 60_000)
    window.addEventListener('focus', load)
    return () => { clearInterval(id); window.removeEventListener('focus', load) }
  }, [load])

  const problems = useMemo(() => toProblems(rows ?? []), [rows])
  const open = openCount(problems)

  const read = async (p: Problem) => {
    setRows(r => (r ?? []).map(x => (x.id === p.id ? { ...x, read: true } : x)))
    await markRead(p.id)
  }
  const readAll = async () => {
    const unread = problems.filter(p => p.unread)
    setRows(r => (r ?? []).map(x => ({ ...x, read: true })))
    await Promise.all(unread.map(p => markRead(p.id)))
  }
  const fix = (p: Problem) => {
    const stackHead = p.stack.split('\n').filter(l => l.trim() && !p.message.includes(l.trim())).slice(0, 4).join('\n')
    const prompt = `Fix this error that visitors hit on my live app (${p.count}×):\n\n${p.message}${stackHead ? `\n\n${stackHead}` : ''}\n\nFind the root cause and fix it without changing anything unrelated. (The stack is from the minified live build, so treat it as a hint.)`
    window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: prompt }))
    void read(p)
  }

  if (rows === null && !failed) return null
  return (
    <section aria-label="Problems" style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ width: 8, height: 8, borderRadius: 99, background: open ? 'var(--app-bad)' : 'var(--app-ok)', flexShrink: 0 }} />
        <b style={{ fontSize: 13, flex: 1 }}>Problems, last 7 days</b>
        {open > 0 && <span style={{ ...note, color: 'var(--app-bad)' }}>{open} to look at</span>}
        {problems.some(p => p.unread) && <button type="button" style={small} onClick={() => void readAll()}>Mark all read</button>}
      </div>
      {failed && !problems.length && <div style={note}>Could not load this just now. It will try again.</div>}
      {!failed && !problems.length && <div style={note}>Nothing has gone wrong in the last 7 days. WyberAi tells you here, in the bell and by email when visitors hit an error{' '}or your published app stops answering.</div>}
      {problems.map(p => {
        const tone = p.kind === 'recovered' || p.resolved ? 'var(--app-ok)' : 'var(--app-bad)'
        return (
          <div key={p.id} style={{ borderTop: '1px solid var(--ide-border)', padding: '8px 0', opacity: p.unread || p.kind === 'down' && !p.resolved ? 1 : 0.7 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 7, height: 7, borderRadius: 99, background: tone, flexShrink: 0 }} />
              <b style={{ fontSize: 12.5, flex: 1 }}>{headline(p)}</b>
              <span style={note}>{ago(p.lastSeen)}</span>
            </div>
            {p.message && <code style={{ display: 'block', margin: '6px 0', fontSize: 11.5, color: p.kind === 'recovered' ? 'var(--ide-text2)' : 'var(--app-bad)', background: 'rgba(239,68,68,0.06)', borderRadius: 6, padding: '5px 8px', wordBreak: 'break-word', whiteSpace: 'pre-wrap', maxHeight: 64, overflow: 'hidden' }}>{p.message}</code>}
            <div style={{ ...note, marginBottom: 6 }}>
              {p.kind === 'script' && <>{p.path ? <>On <code>{p.path}</code>. </> : null}First seen {ago(p.firstSeen)}.</>}
              {p.kind === 'down' && <>First noticed {ago(p.firstSeen)}.{p.resolved ? ' It answered again afterwards.' : ' It is checked again every 30 minutes.'}</>}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {p.kind === 'script' && <button type="button" style={{ ...small, background: 'var(--app-bad)', color: 'var(--app-on-solid)', border: 'none' }} onClick={() => fix(p)}>Fix it</button>}
              {p.kind === 'down' && !p.resolved && p.liveUrl && <a href={p.liveUrl} target="_blank" rel="noopener noreferrer" style={{ ...small, textDecoration: 'none', display: 'inline-block' }}>Open the live app</a>}
              {p.kind === 'script' && p.stack && <button type="button" style={small} aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>{openId === p.id ? 'Hide details' : 'Details'}</button>}
              {p.unread && <button type="button" style={small} onClick={() => void read(p)}>Mark read</button>}
            </div>
            {openId === p.id && <pre style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--ide-text2)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 160, overflow: 'auto' }}>{p.stack}</pre>}
          </div>
        )
      })}
    </section>
  )
}
