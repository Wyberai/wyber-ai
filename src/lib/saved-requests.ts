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
