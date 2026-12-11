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

export const APP_BACK_FINGERPRINT = 'app-back'

/** The addresses to visit for one published app: its WyberAi address, and its own domain when that is connected and verified. */
export function addressesFor(p: { subdomain: string; custom_domain?: string | null; custom_domain_verified?: boolean | null }): string[] {
  const list = [`https://wyberai.com/app/${p.subdomain}`]
  const d = (p.custom_domain ?? '').trim().toLowerCase()
  if (d && p.custom_domain_verified && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)) list.push(`https://${d}`)
  return list
}

/** Which address failed, in the owner's words. */
export function downMessageFor(address: string, status: number | null): string {
  const where = address.replace(/^https:\/\//, '')
  return status === null
    ? `${where} did not answer when WyberAi checked it.`
    : `${where} answered with an error (HTTP ${status}) when WyberAi checked it.`
}
