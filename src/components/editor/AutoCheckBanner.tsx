'use client'
import { useEffect, useRef, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { fixPrompt, type CheckReport } from '@/lib/build-check'
import { readHarness } from '@/lib/harness'
import { createClient } from '@/lib/supabase/client'

// After a change the AI made has settled, the app is run in a real browser and one line says how it went. It never changes anything by itself:
// "Fix it" sends an ordinary chat message (priced like any edit). Quiet when the check is off, fails or cannot run.
const SETTLE_MS = 6000

export function AutoCheckBanner({ projectId }: { projectId: string }) {
  const turn = useEditorStore(s => s.generationTurnSeq)
  const busy = useEditorStore(s => s.isGenerating)
  const [state, setState] = useState<{ status: 'idle' } | { status: 'checking' } | ({ status: 'done' } & CheckReport)>({ status: 'idle' })
  const checkedTurn = useRef(turn)

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_AUTO_CHECK !== 'on') return
    if (busy) { setState({ status: 'idle' }); return }
    if (turn === checkedTurn.current) return
    // A staged build pauses between stages, so wait until it has been still for a while.
    const timer = setTimeout(async () => {
      if (useEditorStore.getState().isGenerating) return
      checkedTurn.current = turn
      // The person can switch this off under My standing checks.
      const { data: who } = await createClient().auth.getUser().catch(() => ({ data: { user: null } }))
      if (!readHarness(who.user?.user_metadata).testAfterBuild) return
      setState({ status: 'checking' })
      try {
        const res = await fetch('/api/build-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, files: useEditorStore.getState().files }) })
        const data = await res.json()
        setState(res.ok && Array.isArray(data.problems) ? { status: 'done', ok: !!data.ok, problems: data.problems } : { status: 'idle' })
      } catch { setState({ status: 'idle' }) }
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [turn, busy, projectId])

  if (state.status === 'idle') return null
  const box = { margin: '8px 10px 0', padding: '9px 11px', borderRadius: 9, border: '1px solid var(--ide-border)', fontSize: 12.5, color: 'var(--ide-text)', display: 'flex', alignItems: 'flex-start', gap: 8 } as const
  if (state.status === 'checking') return <div role="status" style={box}>Testing it on a phone and a desktop…</div>
  return (
    <div role="status" style={{ ...box, borderColor: state.ok ? 'rgba(34,197,94,0.45)' : 'rgba(245,158,11,0.55)' }}>
      <div style={{ flex: 1 }}>
        {state.ok ? 'Tested on a phone and a desktop: no problems found.' : (
          <>
            <strong>The test found {state.problems.length} problem{state.problems.length === 1 ? '' : 's'}.</strong>
            {state.problems.slice(0, 3).map(p => <div key={p.title} style={{ color: 'var(--ide-text2)', marginTop: 3 }}>{p.title}</div>)}
            <button type="button" onClick={() => { window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: fixPrompt(state.problems) })); setState({ status: 'idle' }) }}
              style={{ marginTop: 7, padding: '5px 12px', borderRadius: 7, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Fix it</button>
          </>
        )}
      </div>
      <button type="button" aria-label="Hide test result" onClick={() => setState({ status: 'idle' })} style={{ background: 'none', border: 'none', color: 'var(--ide-text3)', cursor: 'pointer', fontSize: 14, lineHeight: 1 }}>×</button>
    </div>
  )
}
