// Holiday offer: the first project was free to create from 24 Dec 2026. The founder ended it on 1 Jan 2027.
// Accounts that already used it keep the lock on publishing and downloading until they pay. Safe to import in the browser.

/** When the offer stopped. Nothing new is free after this. */
export const HOLIDAY_OFFER_ENDS = Date.parse('2027-01-01T00:00:00Z')
export const HOLIDAY_OFFER_LINE = 'Holiday offer: build and preview your first project free until 5 January. Publishing and downloading need a paid plan or credit top-up.'
export const HOLIDAY_LOCK_MESSAGE = 'This account used the free holiday build. To publish, download or share, choose a plan or buy credits on the Pricing page.'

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
