// Words the person says must stay in their app (a phone number, a price, a promise). Checked against the files themselves,
// so it costs nothing and cannot be talked out of it. Kept in this browser, per project.
export const mustKeepKey = (projectId: string) => `wyber-must-keep:${projectId}`
export const MAX_KEPT = 12

export function readKept(raw: string | null): string[] {
  try {
    const list = JSON.parse(raw ?? '[]')
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string' && !!s.trim()).slice(0, MAX_KEPT) : []
  } catch { return [] }
}

const flat = (s: string) => s.replace(/\s+/g, ' ').toLowerCase()

/** The kept words that no file holds any more. */
export function missingKept(files: Record<string, unknown>, kept: string[]): string[] {
  const all = flat(Object.values(files).map(v => typeof v === 'string' ? v : String((v as { content?: unknown } | null)?.content ?? '')).join('\n'))
  return kept.filter(k => !all.includes(flat(k.trim())))
}
