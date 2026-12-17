// Composio (the service that signs people in to Google, Slack and HubSpot for us) can fail in ways its own error text describes in detail.
// The person is told one plain sentence, never the service's text, and nothing waits forever.

/** One plain sentence for the person. The detail is for our logs only. */
export function composioMessage(e: unknown): string {
  const err = e as { status?: number; statusCode?: number; code?: string | number; name?: string; message?: string } | null
  const status = Number(err?.status ?? err?.statusCode ?? (typeof err?.code === 'number' ? err.code : NaN))
  if (err?.name === 'TimeoutError' || /timed out|timeout|too long/i.test(String(err?.message ?? ''))) return 'The connection service took too long to answer. Nothing was changed. Try again in a minute.'
  if (status === 429) return 'The connection service is busy. Wait a minute and try again.'
  if (status === 404) return 'That connection could not be found. It may already have been removed.'
  if (status >= 400 && status < 500) return 'The connection service did not accept that. Nothing was changed. Try again, and tell us if it keeps happening.'
  return 'The connection service is not answering right now. Nothing was changed. Try again in a few minutes.'
}

/** Gives up on a call that does not answer. */
export function withTimeout<T>(work: Promise<T>, ms = 25_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const gaveUp = new Promise<never>((_r, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('The service took too long to answer.'), { name: 'TimeoutError' })), ms) })
  return Promise.race([work, gaveUp]).finally(() => clearTimeout(timer))
}

/** Toolkit names are short lowercase words, such as gmail or googlesheets. Anything else is not one. */
export const isToolkitName = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{1,39}$/.test(v)
