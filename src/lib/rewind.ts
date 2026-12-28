// Rewind: put the code back to how it was just before a message, and take the chat back to the same point. Every turn already saves a
// snapshot labelled with the start of its message (ChatPanel); this finds the one that belongs to a message.

export interface SnapshotRow { id: string; label: string; created_at: string }

export const rewindLabel = (message: string) => `Before: ${message.slice(0, 40) || 'edit'}`

/** A snapshot is taken moments after its message; further apart than this and it belongs to another turn. */
export const MATCH_WINDOW_MS = 10 * 60_000

/** The snapshot taken for this message, or null. Never guesses from time alone: a wrong version is worse than none. */
export function pickSnapshot(rows: SnapshotRow[], message: { content: string; timestamp: number }): SnapshotRow | null {
  const label = rewindLabel(message.content)
  let best: SnapshotRow | null = null
  let gap = MATCH_WINDOW_MS
  for (const row of rows) {
    if (row.label !== label) continue
    const d = Math.abs(new Date(row.created_at).getTime() - message.timestamp)
    if (d <= gap) { best = row; gap = d }
  }
  return best
}
