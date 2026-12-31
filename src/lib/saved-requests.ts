// Requests a person chose to keep for reuse, in this browser only. Nothing is saved unless they press Save.
export const SAVED_KEY = 'wyber-saved-requests'
export const MAX_SAVED = 20
const MAX_LENGTH = 2000

export function readSaved(raw: string | null): string[] {
  try {
    const list = JSON.parse(raw ?? '[]')
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string' && !!s.trim()).slice(0, MAX_SAVED) : []
  } catch { return [] }
}

/** Newest first, once each. */
export const withSaved = (list: string[], text: string): string[] => {
  const t = text.trim().slice(0, MAX_LENGTH)
  return t ? [t, ...list.filter(s => s !== t)].slice(0, MAX_SAVED) : list
}

const wordsOf = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w.length > 2))

/** The latest request, if much the same has been asked twice before and it is not saved yet. Short replies never count. */
export function repeatedRequest(asked: string[], saved: string[]): string | null {
  const latest = asked[asked.length - 1]?.trim() ?? ''
  const words = wordsOf(latest)
  if (words.size < 4 || latest.length > MAX_LENGTH) return null
  const alike = (other: string) => {
    const theirs = wordsOf(other)
    const shared = [...words].filter(w => theirs.has(w)).length
    return shared / (words.size + theirs.size - shared) >= 0.7
  }
  if (saved.some(alike)) return null
  return asked.slice(0, -1).filter(alike).length >= 2 ? latest : null
}
