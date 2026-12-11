/**
 * Is a published app answering? The owner is told when it is not, through the same alert a visitor's script error raises.
 * Pure helpers; the cron route does the fetching and the sending.
 */

export const APP_DOWN_FINGERPRINT = 'app-down'

/** A page that answers with a success or a redirect is up. Everything else, including a timeout, is down. */
export function isUp(status: number | null): boolean {
  return status !== null && status >= 200 && status < 400
}

export function downMessage(status: number | null): string {
  return status === null
    ? 'Your published app did not answer when WyberAi checked it.'
    : `Your published app answered with an error (HTTP ${status}) when WyberAi checked it.`
}

/** Two tries a few seconds apart, so one slow request does not raise an alert. Returns the last status seen, or null for no answer. */
export async function checkApp(url: string, fetcher: typeof fetch = fetch, tries = 2, waitMs = 3000): Promise<number | null> {
  let status: number | null = null
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetcher(url, { redirect: 'follow', signal: AbortSignal.timeout(12_000), headers: { 'User-Agent': 'wyberai-app-check/1.0' } })
      status = res.status
      if (isUp(status)) return status
    } catch { status = null }
    if (i < tries - 1 && waitMs > 0) await new Promise(r => setTimeout(r, waitMs))
  }
  return status
}
