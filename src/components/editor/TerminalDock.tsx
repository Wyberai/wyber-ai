'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { applyToProject, useChangeReview } from '@/store/change-review'
import { addInfo, appendOutput, type Line } from '@/lib/sandbox/terminal-text'
import { PROGRAMS } from '@/lib/sandbox/policy'

/**
 * A terminal drawer under the code editor. It runs ONE command at a time in an isolated Vercel Sandbox (not on this computer and not
 * on WyberAi's own servers), shows the output as it arrives, and brings files the command changed back through the change review,
 * saved and undoable. It is a command runner, not a full shell: no pipes or chaining, and nothing that needs keyboard input.
 * Appears only when the server has it switched on.
 */

const QUICK = ['npm install', 'npm run build', 'npm test', 'ls']
const color = (l: Line) => (l.stream === 'stderr' ? 'var(--app-bad)' : l.stream === 'info' ? 'var(--app-accent)' : '#e5e7eb')

export function TerminalDock() {
  const projectId = useEditorStore(s => s.project?.id)
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState<{ name: string; endsAt: number } | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState<'start' | 'run' | null>(null)
  const [left, setLeft] = useState('')
  const history = useRef<string[]>([])
  const hIdx = useRef(-1)
  const abort = useRef<AbortController | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { fetch('/api/sandbox').then(r => r.json()).then(j => setEnabled(j.enabled === true)).catch(() => {}) }, [])
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [lines])
  // A new project is a new terminal.
  useEffect(() => { setSession(null); setLines([]); setOpen(false) }, [projectId])
  useEffect(() => {
    if (!session) { setLeft(''); return }
    const tick = () => {
      const ms = session.endsAt - Date.now()
      if (ms <= 0) { setSession(null); setLines(l => addInfo(l, 'This terminal session has ended. Start a new one to keep going.')); return }
      setLeft(`${Math.ceil(ms / 60_000)} min left`)
    }
    tick()
    const id = setInterval(tick, 15_000)
    return () => clearInterval(id)
  }, [session])

  const say = useCallback((t: string) => setLines(l => addInfo(l, t)), [])
  const post = (body: Record<string, unknown>, signal?: AbortSignal) => fetch('/api/sandbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }), signal })

  const start = async () => {
    setBusy('start')
    const r = await post({ action: 'start' }).catch(() => null)
    const j = r ? await r.json().catch(() => ({})) : {}
    setBusy(null)
    if (!r || !r.ok) { say(j.error || 'The terminal could not start. Nothing was changed.'); return }
    setSession({ name: j.name, endsAt: Date.now() + (j.minutes ?? 15) * 60_000 })
    say(`Terminal ready for ${j.minutes ?? 15} minutes. It can reach the package registries and nothing else. You can run: ${PROGRAMS.join(', ')}.`)
  }
  const stop = async () => {
    if (!session) return
    abort.current?.abort()
    await post({ action: 'stop', name: session.name }).catch(() => {})
    setSession(null); say('Terminal stopped.')
  }

  const bringBack = async (changed: Record<string, string>, deleted: string[], skipped: { path: string; reason: string }[]) => {
    const names = [...Object.keys(changed), ...deleted]
    if (names.length) {
      // The review remembers how every file was before this, so the change can be kept or undone like an AI build's.
      useChangeReview.getState().capture(projectId!, useEditorStore.getState().files)
      const ok = await applyToProject({ ...changed, ...Object.fromEntries(deleted.map(d => [d, null])) })
      say(ok ? `Brought back ${names.length} file${names.length === 1 ? '' : 's'} for review: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''}. Keep or undo them in the review bar.` : 'The command changed files but they could not be saved to the project. Nothing in your project was changed.')
    }
    if (skipped.length) say(`Not brought back: ${skipped.slice(0, 5).map(s => `${s.path} (${s.reason})`).join('; ')}.`)
  }

  const run = async (command: string) => {
    const cmd = command.trim()
    if (!cmd || !session || busy) return
    history.current = [cmd, ...history.current.filter(h => h !== cmd)].slice(0, 50); hIdx.current = -1
    setInput(''); setBusy('run'); say(`$ ${cmd}`)
    const ac = new AbortController(); abort.current = ac
    // Edits typed but not saved yet go along, so the command sees what you see.
    const overrides: Record<string, string> = {}
    for (const f of Object.values(useEditorStore.getState().files)) if (f.isDirty) overrides[f.path] = f.content
    try {
      const res = await post({ action: 'run', name: session.name, command: cmd, overrides }, ac.signal)
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}))
        say(j.error || 'The command could not be run.')
        if (res.status === 410) setSession(null)
        return
      }
      const reader = res.body.getReader(), dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let nl: number
        while ((nl = buf.indexOf('\n')) >= 0) {
          const raw = buf.slice(0, nl); buf = buf.slice(nl + 1)
          if (!raw.trim()) continue
          let ev: { type: string; stream?: 'stdout' | 'stderr'; data?: string; exitCode?: number | null; timedOut?: boolean; changed?: Record<string, string>; deleted?: string[]; skipped?: { path: string; reason: string }[]; message?: string }
          try { ev = JSON.parse(raw) } catch { continue }
          if (ev.type === 'output' && ev.data) setLines(l => appendOutput(l, ev.stream ?? 'stdout', ev.data!))
          else if (ev.type === 'error') say(ev.message || 'The command could not be run.')
          else if (ev.type === 'done') {
            say(ev.timedOut ? 'Stopped: it ran longer than the time limit.' : ev.exitCode === 0 ? 'Finished.' : ev.exitCode === null ? 'Stopped.' : `Exited with code ${ev.exitCode}.`)
            await bringBack(ev.changed ?? {}, ev.deleted ?? [], ev.skipped ?? [])
          }
        }
      }
    } catch (e) {
      say((e as Error).name === 'AbortError' ? 'Stopped.' : 'The connection dropped. The command may still have run; run it again to see.')
    } finally { setBusy(null); abort.current = null }
  }

  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { void run(input); return }
    if (e.key === 'ArrowUp' && history.current.length) { e.preventDefault(); hIdx.current = Math.min(hIdx.current + 1, history.current.length - 1); setInput(history.current[hIdx.current]) }
    if (e.key === 'ArrowDown') { e.preventDefault(); hIdx.current = Math.max(hIdx.current - 1, -1); setInput(hIdx.current < 0 ? '' : history.current[hIdx.current]) }
    if (e.key === 'c' && e.ctrlKey && busy === 'run') { e.preventDefault(); abort.current?.abort() }
  }

  const shown = useMemo(() => lines.slice(-600), [lines])
  if (!enabled || !projectId) return null
  const btn = { padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(232,238,247,.25)', background: 'transparent', color: 'var(--app-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' } as const

  return (
    <section aria-label="Terminal" style={{ flexShrink: 0, borderTop: '1px solid var(--ide-border)', background: 'var(--app-bg)', color: 'var(--app-text)', display: 'flex', flexDirection: 'column', height: open ? 260 : 30 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px', height: 30, flexShrink: 0 }}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ ...btn, border: 'none', padding: 0, fontFamily: 'monospace' }}>{open ? '▾' : '▸'} Terminal</button>
        {session && <span style={{ fontSize: 11, color: 'var(--app-text-3)' }}>{busy === 'run' ? 'running…' : left}</span>}
        <span style={{ flex: 1 }} />
        {open && session && busy === 'run' && <button type="button" style={btn} onClick={() => abort.current?.abort()}>Stop command</button>}
        {open && session && <button type="button" style={btn} onClick={() => void stop()}>End session</button>}
        {open && lines.length > 0 && <button type="button" style={btn} onClick={() => setLines([])}>Clear</button>}
      </div>
      {open && (
        <>
          <div ref={box} role="log" aria-live="polite" aria-label="Terminal output" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '4px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: 12, lineHeight: 1.5 }}>
            {!session && lines.length === 0 && (
              <div style={{ color: 'var(--app-text-2)', fontFamily: 'inherit' }}>
                Run commands like <code>npm install</code> or <code>npm run build</code> in an isolated machine, away from your computer. Files a command changes come back through the review bar, so you can keep or undo them. One command at a time; nothing is run until you press Enter.
              </div>
            )}
            {shown.map((l, i) => <div key={i} style={{ color: color(l), whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{l.spans.length ? l.spans.map((s, j) => <span key={j} style={{ color: s.color, fontWeight: s.bold ? 700 : undefined }}>{s.text}</span>) : ' '}</div>)}
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 10px', borderTop: '1px solid rgba(150,190,235,.15)', flexShrink: 0 }}>
            {!session ? (
              <button type="button" style={{ ...btn, background: 'var(--app-accent)', color: 'var(--app-on-solid)', border: 'none' }} disabled={busy !== null} onClick={() => void start()}>{busy === 'start' ? 'Starting…' : 'Start terminal'}</button>
            ) : (
              <>
                <span aria-hidden style={{ color: 'var(--app-accent)', fontFamily: 'monospace' }}>$</span>
                <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={key} disabled={busy === 'run'} aria-label="Command" placeholder={busy === 'run' ? 'running…' : 'npm run build'} autoComplete="off" spellCheck={false}
                  style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', color: 'var(--app-text)', fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }} />
                {QUICK.map(q => <button key={q} type="button" style={btn} disabled={busy !== null} onClick={() => void run(q)}>{q}</button>)}
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}
