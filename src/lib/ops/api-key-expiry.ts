// Warning before an API key stops working. Only keys that are in use get a warning: a key nobody has touched in a month is not a surprise.

export interface KeyRow { id: string; user_id: string; name: string | null; active: boolean | null; expires_at: string | null; last_used_at: string | null }

export const WARN_DAYS = 7
export const IN_USE_DAYS = 30
const DAY = 86_400_000

/** Active keys that expire within the next WARN_DAYS days and were used within the last IN_USE_DAYS days. Soonest first. */
export function keysToWarn(rows: KeyRow[], now = Date.now()): KeyRow[] {
  return rows
    .filter(k => {
      if (k.active === false || !k.expires_at) return false
      const end = new Date(k.expires_at).getTime()
      if (!(end > now) || end - now > WARN_DAYS * DAY) return false
      const used = k.last_used_at ? new Date(k.last_used_at).getTime() : 0
      return now - used <= IN_USE_DAYS * DAY
    })
    .sort((a, b) => new Date(a.expires_at!).getTime() - new Date(b.expires_at!).getTime())
}

export function daysLeft(expiresAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / DAY))
}
