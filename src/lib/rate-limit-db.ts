import { createServiceClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'

/**
 * Durable counterpart to rate-limit.ts's in-memory limiter, for endpoints
 * where the bound needs to actually hold across cold starts and concurrent
 * serverless instances (currently: /api/oauth/token, /api/oauth/register).
 * Backed by the rate_limit_hit() Postgres function (migration
 * 20260811000001) so the increment-or-reset-and-increment is atomic.
 */
export async function rateLimitDb(key: string, maxRequests: number, windowMs: number): Promise<{ allowed: boolean; remaining: number }> {
  try {
    const db = createServiceClient()
    const { data, error } = await db.rpc('rate_limit_hit', { p_key: key, p_window_ms: windowMs, p_max: maxRequests })
    if (error || !data || !data[0]) {
      // The database cannot count right now: keep a bound from this server's own memory rather than none at all.
      console.error('[rate-limit-db] rate_limit_hit failed, using the in-memory limit:', error)
      return rateLimit(key, maxRequests, windowMs)
    }
    return { allowed: data[0].allowed, remaining: data[0].remaining }
  } catch (e) {
    console.error('[rate-limit-db] unexpected error, using the in-memory limit:', e)
    return rateLimit(key, maxRequests, windowMs)
  }
}
