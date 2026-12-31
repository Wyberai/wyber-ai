// The part of Continuum's API the sales desk uses: mailboxes, sequences, suppression, verification, replies and the
// lead finder. It has its own key (DESK_CONTINUUM_API_KEY) so cold outreach sits on an account of its own, away from
// the one that sends sign-in links.

const base = () => (process.env.DESK_CONTINUUM_URL ?? 'https://api.continuumapi.com/v1').replace(/\/$/, '')
export const continuumReady = (): boolean => !!process.env.DESK_CONTINUUM_API_KEY

export async function continuum<T = Record<string, unknown>>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  const key = process.env.DESK_CONTINUUM_API_KEY
  if (!key) throw new Error('DESK_CONTINUUM_API_KEY is not set')
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { 'X-API-Key': key, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Continuum ${res.status}: ${text.slice(0, 200)}`)
  return (text ? JSON.parse(text) : {}) as T
}

export interface Mailbox { id: string; username: string; status: string; dailyLimit: number; sentToday: number }
export const mailboxes = async (): Promise<Mailbox[]> => (await continuum<{ data: Mailbox[] }>('GET', '/mailboxes')).data ?? []

export interface Reply { id: string; fromEmail: string; subject: string | null; bodySnippet: string | null; receivedAt: string }
export const replies = async (): Promise<Reply[]> => (await continuum<{ data: Reply[] }>('GET', '/inbox?limit=100')).data ?? []

/** What Continuum says about an address. 'invalid' is never written to. */
export async function verifyAddress(email: string): Promise<string> {
  const r = await continuum<{ status?: string }>('POST', '/verify', { email })
  return String(r.status ?? 'unknown').toLowerCase()
}
