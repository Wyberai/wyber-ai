// Drafts a search ad campaign from the owner's description. It costs us, so it is off unless NEXT_PUBLIC_AD_PLAN=on and allowed
// three times a day. Nothing is sent to any ad account.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { readPlan } from '@/lib/ad-plan'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
  if (process.env.NEXT_PUBLIC_AD_PLAN !== 'on') return fail('Not found', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  const about = String((await req.json().catch(() => ({})))?.about ?? '').trim().slice(0, 1500)
  if (about.length < 10) return fail('Say what you sell, where, and who should see the ads.', 400)
  if (!(await rateLimitDb(`ad-plan:${user.id}`, 3, 86_400_000)).allowed) return fail('That is today’s limit. Try again tomorrow.', 429)
  try {
    const anthropic = createAnthropic('app/api/assist/ad-plan', { apiKey: process.env.ANTHROPIC_API_KEY! })
    const res = await anthropic.messages.create({
      model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: 1200,
      system: 'You draft one Google search ad campaign. Reply with JSON only: {"campaign": string, "dailyBudget": number, "keywords": string[10-15], "headlines": string[8-12, at most 30 characters each], "descriptions": string[3-4, at most 90 characters each]}. Use only facts given to you: no invented prices, offers, awards or guarantees. dailyBudget is a sensible starting figure in the currency of the place named.',
      messages: [{ role: 'user', content: about }],
    })
    const plan = readPlan(res.content.map(b => (b.type === 'text' ? b.text : '')).join(''))
    return plan ? NextResponse.json({ plan }) : fail('The draft did not finish. Try again.', 502)
  } catch {
    return fail('The draft did not finish. Try again.', 502)
  }
}
