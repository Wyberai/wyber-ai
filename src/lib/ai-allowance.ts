// A ceiling on the AI helpers that cost no credits, per account. Without one, a free account could call them in a loop and
// run up the AI bill. Set far above what a person does in an editor; it changes no price and takes no credits.
import { NextResponse } from 'next/server'
import { rateLimitDb } from '@/lib/rate-limit-db'

const HOUR = 3_600_000
export const AI_PER_HOUR = 120
export const AI_PER_DAY = 600

/** Null when the call may go ahead, otherwise the answer to send back. */
export async function overAiAllowance(userId: string): Promise<NextResponse | null> {
  const allowed = (await rateLimitDb(`ai-free:h:${userId}`, AI_PER_HOUR, HOUR)).allowed
    && (await rateLimitDb(`ai-free:d:${userId}`, AI_PER_DAY, 24 * HOUR)).allowed
  return allowed ? null : NextResponse.json({ error: 'That is a lot of requests in a short time. Try again in a little while.' }, { status: 429 })
}
