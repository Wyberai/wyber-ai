import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { rateLimit } from '@/lib/rate-limit'
import { filesForReading, readMissing, reviewPrompt } from '@/lib/review-asked'

export const maxDuration = 60

// Press-only, small model, no credits taken: it costs us, so it is off unless NEXT_PUBLIC_ASKED_CHECK=on and limited per person.
export async function POST(req: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
  if (process.env.NEXT_PUBLIC_ASKED_CHECK !== 'on') return fail('Not found', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  const body = await req.json().catch(() => ({}))
  const request = typeof body.request === 'string' ? body.request.trim() : ''
  const files = filesForReading(body.files && typeof body.files === 'object' ? body.files : {})
  if (!request || !files.text) return fail('Nothing to check.', 400)
  if (!rateLimit(`asked:${user.id}`, 10, 3_600_000).allowed) return fail('Too many checks. Try again later.', 429)
  try {
    const anthropic = createAnthropic('app/api/review-asked', { apiKey: process.env.ANTHROPIC_API_KEY! })
    const res = await anthropic.messages.create({ model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: 1200, messages: [{ role: 'user', content: reviewPrompt(request, files) }] })
    const missing = readMissing(res.content.map(b => (b.type === 'text' ? b.text : '')).join(''))
    return missing ? NextResponse.json({ missing, partial: files.cut }) : fail('The check did not finish. Try again.', 502)
  } catch {
    return fail('The check did not finish. Try again.', 502)
  }
}
