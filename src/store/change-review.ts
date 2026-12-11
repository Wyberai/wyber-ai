'use client'
// What the AI changed in the current review, and keep / undo for it.
// The base is every file's text from the moment the first build of a review started. It stays until everything is kept or undone,
// so changes from several follow-up builds are reviewed together and survive a page reload (kept in this tab's session storage).
import { create } from 'zustand'
import { useEditorStore, type FileNode } from '@/store/editor'
import { persistProjectFiles } from '@/lib/persist-project'
import { forSaving } from '@/lib/hand-edits'
import { hunksBetween, keepHunk, undoHunk } from '@/lib/change-review'

const KEY = 'wyber:change-review:'
type Base = Record<string, string>

interface ReviewState {
  projectId: string | null
  base: Base | null
  open: boolean
  selected: string | null
  busy: boolean
  /** Plain-words result of the last action. `ok: false` means it did not do what was asked. */
  notice: { ok: boolean; text: string } | null
  capture: (projectId: string, files: Record<string, { content?: string }>) => void
  restore: (projectId: string) => void
  clear: () => void
  setOpen: (v: boolean) => void
  select: (path: string | null) => void
  dismissNotice: () => void
  /** Files the person saved by hand are theirs, not the AI's: they stop showing as changes. */
  acceptPaths: (paths: string[]) => void
  keepFile: (path: string) => void
  keepAll: () => void
  keepHunkAt: (path: string, hunkId: string) => void
  undoFile: (path: string) => Promise<void>
  undoAll: () => Promise<void>
  undoHunkAt: (path: string, hunkId: string) => Promise<void>
}

const contents = (files: Record<string, { content?: string }>): Base => Object.fromEntries(Object.entries(files).map(([p, f]) => [p, f?.content ?? '']))

function saveSession(projectId: string | null, base: Base | null) {
  try {
    if (!projectId) return
    if (base) sessionStorage.setItem(KEY + projectId, JSON.stringify(base))
    else sessionStorage.removeItem(KEY + projectId)
  } catch { /* too large or blocked: the review still works until the page is closed */ }
}

const node = (path: string, content: string, files: Record<string, FileNode>): FileNode => ({ path, content, language: files[path]?.language ?? 'plaintext' })

/** Writes the given file texts into the editor and saves the project. Returns true only if the saved project holds exactly those texts. */
/** Puts these file texts (null = remove the file) into the editor and saves the project. True only if the project then holds exactly them. */
export async function applyToProject(changes: Record<string, string | null>): Promise<boolean> {
  try { return await applyToProjectUnsafe(changes) } catch { return false }
}

async function applyToProjectUnsafe(changes: Record<string, string | null>): Promise<boolean> {
  const ed = useEditorStore.getState()
  const files: Record<string, FileNode> = { ...ed.files }
  for (const [path, text] of Object.entries(changes)) {
    if (text === null) delete files[path]
    else files[path] = node(path, text, ed.files)
  }
  ed.setFiles(files)
  const after = useEditorStore.getState().files
  for (const [path, text] of Object.entries(changes)) {
    if (text === null ? path in after : after[path]?.content !== text) return false
  }
  const id = ed.project?.id
  if (!id) return false
  return persistProjectFiles(id, forSaving(after), (ed.project as { userId?: string } | null)?.userId)
}

export const useChangeReview = create<ReviewState>((set, get) => {
  const finish = (ok: boolean, text: string) => set({ busy: false, notice: { ok, text } })

  return {
    projectId: null, base: null, open: false, selected: null, busy: false, notice: null,

    capture: (projectId, files) => {
      if (get().base && get().projectId === projectId) return
      const base = contents(files)
      set({ projectId, base, notice: null })
      saveSession(projectId, base)
    },
    restore: (projectId) => {
      if (get().base && get().projectId === projectId) return
      try {
        const raw = sessionStorage.getItem(KEY + projectId)
        if (raw) set({ projectId, base: JSON.parse(raw) as Base })
      } catch { /* nothing saved */ }
    },
    clear: () => { saveSession(get().projectId, null); set({ base: null, open: false, selected: null, notice: null }) },
    setOpen: (open) => set({ open }),
    select: (selected) => set({ selected }),
    dismissNotice: () => set({ notice: null }),

    acceptPaths: (paths) => {
      const { base, projectId } = get()
      if (!base) return
      const files = useEditorStore.getState().files
      const next = { ...base }
      for (const p of paths) if (files[p]) next[p] = files[p].content
      set({ base: next }); saveSession(projectId, next)
    },

    keepFile: (path) => {
      const { base, projectId } = get()
      if (!base) return
      const cur = useEditorStore.getState().files[path]
      const next = { ...base }
      if (cur) next[path] = cur.content; else delete next[path]
      set({ base: next, notice: { ok: true, text: `Kept the changes in ${path}.` } }); saveSession(projectId, next)
    },
    keepAll: () => { set({ notice: null }); get().clear() },

    keepHunkAt: (path, hunkId) => {
      const { base, projectId } = get()
      const cur = useEditorStore.getState().files[path]
      if (!base || !cur) return
      const hunk = hunksBetween(base[path] ?? '', cur.content).find(h => h.id === hunkId)
      if (!hunk) { set({ notice: { ok: false, text: 'That change is no longer there as it was, so nothing was changed. Reopen the review to see the current state.' } }); return }
      const r = keepHunk(base[path] ?? '', hunk)
      if (!r.ok) { set({ notice: { ok: false, text: r.reason } }); return }
      const next = { ...base, [path]: r.text }
      set({ base: next }); saveSession(projectId, next)
    },

    undoHunkAt: async (path, hunkId) => {
      const { base, busy } = get()
      const cur = useEditorStore.getState().files[path]
      if (busy || !base || !cur) return
      const hunk = hunksBetween(base[path] ?? '', cur.content).find(h => h.id === hunkId)
      if (!hunk) { set({ notice: { ok: false, text: 'That change is no longer there as it was, so nothing was changed. Reopen the review to see the current state.' } }); return }
      const r = undoHunk(cur.content, hunk)
      if (!r.ok) { set({ notice: { ok: false, text: r.reason } }); return }
      set({ busy: true })
      const ok = await applyToProject({ [path]: r.text })
      finish(ok, ok ? `Put that change in ${path} back as it was.` : `Could not put that change back in ${path}. Nothing was changed.`)
    },

    undoFile: async (path) => {
      const { base, busy } = get()
      if (busy || !base) return
      set({ busy: true })
      const ok = await applyToProject({ [path]: path in base ? base[path] : null })
      finish(ok, ok ? `Put ${path} back as it was.` : `Could not put ${path} back. Nothing was changed.`)
    },

    undoAll: async () => {
      const { base, busy, projectId } = get()
      if (busy || !base) return
      const files = useEditorStore.getState().files
      const changes: Record<string, string | null> = {}
      for (const p of new Set([...Object.keys(base), ...Object.keys(files)])) {
        const before = p in base ? base[p] : null
        const now = files[p]?.content ?? null
        if (before !== now) changes[p] = before
      }
      if (!Object.keys(changes).length) { get().clear(); return }
      set({ busy: true })
      const ok = await applyToProject(changes)
      if (ok) { saveSession(projectId, null); set({ base: null, open: false, selected: null, busy: false, notice: { ok: true, text: `Put ${Object.keys(changes).length} file${Object.keys(changes).length === 1 ? '' : 's'} back as they were.` } }) }
      else finish(false, 'Could not put the files back. Nothing was changed.')
    },
  }
})
