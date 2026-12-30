// Who else has this project open. The channel is not private, so only initials and a random id per tab are sent:
// nothing that names a person or reaches into the project.
export interface Seen { id: string; initials: string }

export function initialsOf(name: string | null | undefined): string {
  const words = String(name ?? '').split('@')[0].split(/[\s._-]+/).filter(Boolean)
  return words.slice(0, 2).map(w => Array.from(w)[0]).join('').toUpperCase() || '?'
}

/** Everyone but this tab, once each, from a realtime presence state. Anything odd in it is ignored. */
export function others(state: Record<string, unknown[]>, mine: string): Seen[] {
  return Object.entries(state)
    .filter(([id]) => id !== mine)
    .map(([id, metas]) => ({ id, initials: String((metas?.[0] as { initials?: unknown } | undefined)?.initials ?? '?').slice(0, 2) }))
    .slice(0, 8)
}
