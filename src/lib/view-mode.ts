// General view (stored as 'simple') or Developer mode. It only decides what is on screen: it changes no project, deletes nothing, and is not
// a permission. What someone may do still comes from their role, and the safety checks are the same in both.

import { useEffect, useSyncExternalStore } from 'react'

export type ViewMode = 'simple' | 'developer'
export const VIEW_KEY = 'wyber-view'

const listeners = new Set<() => void>()
// Kept here too, so a browser that blocks storage still remembers the choice until the page is closed.
let inMemory: ViewMode | null = null

export function chosenView(): ViewMode | null {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY)
    if (stored === 'simple' || stored === 'developer') return stored
  } catch { /* storage blocked */ }
  return inMemory
}

// Counts choices made on this page, so that a slower answer from the account never undoes a newer choice.
let choices = 0

export function setView(mode: ViewMode): void {
  choices++
  inMemory = mode
  try { window.localStorage.setItem(VIEW_KEY, mode) } catch { /* storage blocked */ }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener) }
}

/** `chosen` is false until the person has picked; until then the Simple view shows. 'unknown' while the page loads. */
export function useViewMode(): { view: ViewMode; developer: boolean; chosen: boolean | 'unknown' } {
  const stored = useSyncExternalStore<ViewMode | null | 'unknown'>(subscribe, chosenView, () => 'unknown')
  const view: ViewMode = stored === 'developer' ? 'developer' : 'simple'
  return { view, developer: view === 'developer', chosen: stored === 'unknown' ? 'unknown' : stored !== null }
}

let asked: Promise<void> | null = null

/** Brings the account's saved view to this browser, once per page. Signed out or offline, the browser's copy stays. */
export function syncViewFromAccount(): Promise<void> {
  asked ??= (async () => {
    const before = choices
    try {
      const res = await fetch('/api/view-mode')
      if (!res.ok) return
      const mode = (await res.json())?.mode
      if ((mode === 'simple' || mode === 'developer') && choices === before) setView(mode)
    } catch { /* the browser's copy is used */ }
  })()
  return asked
}

export function useViewFromAccount(): void {
  useEffect(() => { void syncViewFromAccount() }, [])
}

/** Changes the view here at once and saves it to the account. False when the account could not be updated. */
export async function chooseViewForAccount(mode: ViewMode): Promise<boolean> {
  setView(mode)
  try {
    const res = await fetch('/api/view-mode', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) })
    return res.ok
  } catch { return false }
}
