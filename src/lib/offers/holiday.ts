// Holiday offer (founder's decision, 24 Dec 2026): the first project is free to create until 5 January.
// Edits after the first build use credits as usual. Safe to import in the browser.

/** The end of 5 January for everyone, the Americas included. */
export const HOLIDAY_OFFER_ENDS = Date.parse('2027-01-06T08:00:00Z')
export const HOLIDAY_OFFER_LINE = 'Holiday offer: your first project is free to create until 5 January.'

export function holidayOfferLive(now: number = Date.now()): boolean {
  return now < HOLIDAY_OFFER_ENDS
}

/** Ask the server whether this person's first build is free. The server decides the charge either way. */
export async function fetchFreeFirstProject(projectId?: string | null): Promise<boolean> {
  if (!holidayOfferLive()) return false
  try {
    const res = await fetch(`/api/offers/first-project?projectId=${encodeURIComponent(projectId ?? '')}`)
    return res.ok && !!(await res.json()).free
  } catch {
    return false
  }
}
