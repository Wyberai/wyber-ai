// Saving what someone typed in the code editor.

import type { FileNode } from '@/store/editor'

export const unsavedPaths = (files: Record<string, FileNode>): string[] => Object.keys(files).filter(p => files[p].isDirty)

/** The project's files as they are stored: without the editor's "unsaved" mark. */
export const forSaving = (files: Record<string, FileNode>): Record<string, FileNode> =>
  Object.fromEntries(Object.entries(files).map(([p, f]) => [p, { path: f.path, content: f.content, language: f.language }]))

/** After a save, the files whose unsaved mark can be cleared: those not typed in again while the save was running. */
export const savedPaths = (sent: Record<string, FileNode>, now: Record<string, FileNode>, dirty: string[]): string[] =>
  dirty.filter(p => now[p] && sent[p] && now[p].content === sent[p].content)
