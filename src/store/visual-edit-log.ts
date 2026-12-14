'use client'
// The list of visual edits made in the preview for each project, newest last. Kept in this tab's session storage, so it survives a reload
// of the page but not a new tab. Pure bookkeeping: the undo itself is lib/visual-edit-log.ts, run by the preview panel.
import { create } from 'zustand'
import type { EditEntry } from '@/lib/visual-edit-log'

const KEY = 'wyber:visual-edits:'
const MAX = 50

const read = (projectId: string): EditEntry[] => {
  try { const v = JSON.parse(sessionStorage.getItem(KEY + projectId) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const write = (projectId: string, list: EditEntry[]) => { try { sessionStorage.setItem(KEY + projectId, JSON.stringify(list)) } catch { /* private mode: the list simply is not kept */ } }

interface State {
  byProject: Record<string, EditEntry[]>
  open: boolean
  ensure: (projectId: string) => void
  add: (projectId: string, entry: EditEntry) => void
  remove: (projectId: string, id: string) => void
  setOpen: (v: boolean) => void
}

export const useVisualEditLog = create<State>((set, get) => ({
  byProject: {},
  open: false,
  ensure: projectId => { if (!get().byProject[projectId]) set(s => ({ byProject: { ...s.byProject, [projectId]: read(projectId) } })) },
  add: (projectId, entry) => set(s => {
    const list = [...(s.byProject[projectId] ?? read(projectId)), entry].slice(-MAX)
    write(projectId, list)
    return { byProject: { ...s.byProject, [projectId]: list } }
  }),
  remove: (projectId, id) => set(s => {
    const list = (s.byProject[projectId] ?? read(projectId)).filter(e => e.id !== id)
    write(projectId, list)
    return { byProject: { ...s.byProject, [projectId]: list } }
  }),
  setOpen: v => set({ open: v }),
}))
