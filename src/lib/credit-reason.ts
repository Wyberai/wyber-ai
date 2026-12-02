// How a credit history line reads to the person. The stored reason is an internal string, for example
// "refund:Empty Generation|Full|Smaller Edit|P=8e375cd6" (a refund, why, which pass, which project), which showed up as it was.

/** The words to show for a stored credit reason. Never returns an internal id or a pipe. */
export function friendlyCreditReason(reason: string | null | undefined): string {
  const raw = String(reason ?? '').trim()
  if (!raw) return 'Credit change'
  // Only the first part says why; the rest are internal pass names and a project id.
  const firstPart = (s: string) => s.split('|')[0].trim()
  const words = (s: string) => firstPart(s).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
  const refund = raw.match(/^refund\s*:\s*(.*)$/i)
  if (refund) {
    const why = words(refund[1])
    return why ? `Refund: ${why}` : 'Refund'
  }
  return sentence(words(raw)) || 'Credit change'
}
