// Web search about the person's business. It costs us, so it is off unless switched on and allowed three times a day.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { MAX_ABOUT, answerText, researchPrompt, tidyBrief } from '@/lib/business-research'

export const maxDuration = 120

export async function POST(req: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
  if (process.env.NEXT_PUBLIC_RESEARCH !== 'on') return fail('Not found', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  const about = String((await req.json().catch(() => ({})))?.about ?? '').trim().slice(0, MAX_ABOUT)
  if (about.length < 5) return fail('Give the business name and town, or its website.', 400)
  if (!(await rateLimitDb(`research:${user.id}`, 3, 86_400_000)).allowed) return fail('That is today’s limit of look-ups. Try again tomorrow.', 429)
  try {
    const anthropic = createAnthropic('app/api/assist/research', { apiKey: process.env.ANTHROPIC_API_KEY! })
    const messages: { role: 'user' | 'assistant'; content: any }[] = [{ role: 'user', content: researchPrompt(about) }]
    const blocks: { type: string; text?: string }[] = []
    // A long search can pause; it is picked up where it left off, a fixed number of times.
    for (let turn = 0; turn < 3; turn++) {
      const res = await anthropic.messages.create({ model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: 1500, messages, tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }] })
      blocks.push(...res.content)
      if (res.stop_reason !== 'pause_turn') break
      messages.push({ role: 'assistant', content: res.content })
    }
    const brief = tidyBrief(answerText(blocks))
    return brief ? NextResponse.json({ brief }) : fail('Nothing was found.', 502)
  } catch {
    return fail('The look-up did not finish. Try again.', 502)
  }
}
