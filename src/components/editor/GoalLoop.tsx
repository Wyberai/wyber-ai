'use client'
// "Work until it is done". Off unless NEXT_PUBLIC_GOAL_LOOP=on. The run lives outside the component, so opening another panel
// does not lose it.
import { useState } from 'react'
import { create } from 'zustand'
import { IDLE, MAX_ROUNDS, runGoal, type GoalState } from '@/lib/goal-loop'
import { useEditorStore } from '@/store/editor'

export const GOAL_LOOP_ON = process.env.NEXT_PUBLIC_GOAL_LOOP === 'on'

// The run belongs to the project it was started in: opening another one ends it.
const useGoal = create<GoalState & { project?: string }>(() => IDLE)
let stop = false
let latest = 0
const openProject = () => useEditorStore.getState().project?.id

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Sends through the chat box and waits for that build to start and then stay finished. */
async function change(message: string): Promise<boolean> {
  const before = useEditorStore.getState().files
  window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: message }))
  let started = false
  for (let i = 0; i < 40 && !started; i++) { await wait(500); started = useEditorStore.getState().isGenerating }
  if (!started) return false
  let quiet = 0
  while (quiet < 6) { await wait(500); quiet = useEditorStore.getState().isGenerating ? 0 : quiet + 1 }
  return useEditorStore.getState().files !== before
}

async function check(goal: string): Promise<string[]> {
  const res = await fetch('/api/review-asked', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: goal, files: useEditorStore.getState().files }) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'The check did not finish.')
  return data.missing ?? []
}

export function GoalLoop() {
  const stored = useGoal()
  const project = useEditorStore(s => s.project?.id)
  const state = stored.project === project ? stored : IDLE
  const busy = useEditorStore(s => s.isGenerating)
  const [open, setOpen] = useState(false)
  const [goal, setGoal] = useState('')

  const start = () => {
    if (!goal.trim() || state.running || busy) return
    stop = false
    const run = ++latest
    const startedIn = openProject()
    const stopped = () => stop || run !== latest || openProject() !== startedIn
    // A run left behind by switching projects must not write over a newer one.
    void runGoal(goal.trim(), { change, check, stopped }, s => { if (run === latest) useGoal.setState({ ...s, project: startedIn }) })
  }

  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  return (
    <div style={{ margin: '6px 10px 0', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" style={button} aria-expanded={open || state.running} onClick={() => setOpen(o => !o)}>Work until it is done</button>
      {(open || state.running) && (
        <div style={{ marginTop: 6, maxWidth: 460 }}>
          {!state.running && (
            <>
              <textarea value={goal} onChange={e => setGoal(e.target.value)} rows={3} aria-label="What should be finished" placeholder="Describe what should be finished"
                style={{ display: 'block', width: '100%', boxSizing: 'border-box', padding: 6, borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'inherit', font: 'inherit' }} />
              <div style={{ margin: '4px 0', color: 'var(--ide-text3)' }}>Makes up to {MAX_ROUNDS} changes, checking after each. Each change uses credits as usual.</div>
              <button type="button" style={button} disabled={!goal.trim() || busy} onClick={start}>Start</button>
            </>
          )}
          <div role="status" style={{ marginTop: 4 }}>
            {state.running && <>Change {state.round} of up to {MAX_ROUNDS}. <button type="button" style={button} onClick={() => { stop = true }}>Stop after this one</button></>}
            {state.ended}
            {!state.running && state.missing.map(m => <div key={m}>· {m}</div>)}
          </div>
        </div>
      )}
    </div>
  )
}
