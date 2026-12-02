// The free plan allows a small number of plan previews a day. When the limit is reached the plan step is refused (HTTP 429) and the
// build carried on without a plan, with nothing in the chat to say why. On the live site a first build answered with a text plan and
// "say go ahead", and nobody could tell it was the daily limit.

export const FREE_PLAN_PREVIEWS_PER_DAY = 5

/** True when a refused plan request was the daily plan-preview limit rather than some other failure. */
export function isPlanLimitResponse(status: number, body?: { error?: unknown } | null): boolean {
  if (status !== 429) return false
  const text = typeof body?.error === 'string' ? body.error : ''
  return text === '' || /plan-preview limit/i.test(text)
}

export const PLAN_LIMIT_NOTE =
  `You have used today's ${FREE_PLAN_PREVIEWS_PER_DAY} free plan previews, so I could not plan this one first. ` +
  `Your build still works: reply "go ahead" and I will build it. The previews come back within 24 hours.`
