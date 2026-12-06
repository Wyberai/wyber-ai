import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { createAnthropic } from '@/lib/ai-usage'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { CHEAP_MODEL, CHEAP_THINKING, CODE_MODEL } from '@/lib/models'
import { actionById } from '@/lib/dev-actions/registry'
import { runAction } from '@/lib/dev-actions/run'
import type { Generate } from '@/lib/dev-actions/ai-actions'

// Developer mode "Actions": one-click checks and drafts. The project is read from the database for the signed-in
// owner, never taken from the request, and the address that is looked at is the one WyberAi published for that project.
// Credits are charged only after the action has produced a result, so a failed run costs nothing.
export const maxDuration = 120

const client = createAnthropic('app/api/dev-actions', { apiKey: process.env.ANTHROPIC_API_KEY ?? 'placeholder' })

const generate: Generate = async ({ system, user, schema, model, maxTokens }) => {
  const res = await client.messages.create({
    model: model === 'code' ? CODE_MODEL : CHEAP_MODEL,
    ...(model === 'cheap' ? { thinking: CHEAP_THINKING } : {}),
    max_tokens: maxTokens,
    system,
    output_config: { format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: user }],
  })
  const text = res.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text
  if (!text) throw new Error('The AI service returned nothing.')
  return JSON.parse(text)
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { projectId, actionId } = await req.json().catch(() => ({})) as { projectId?: string; actionId?: string }
    if (!projectId || typeof projectId !== 'string' || !actionId || typeof actionId !== 'string') return NextResponse.json({ error: 'Missing projectId or actionId' }, { status: 400 })
    const def = actionById(actionId)
    if (!def || def.opens) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

    const { allowed } = rateLimit(`dev-action:${user.id}`, 30, 60 * 60 * 1000)
    if (!allowed) return NextResponse.json({ error: 'That is a lot of checks in an hour. Try again in a little while.' }, { status: 429 })

    const admin = await createAdminClient()
    const { data: project } = await admin.from('projects').select('name, files, published_url, is_public').eq('id', projectId).eq('user_id', user.id).single()
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    const cost = def.credits
    const { data: profile } = await admin.from('profiles').select('credits').eq('id', user.id).single()
    if ((profile?.credits ?? 0) < cost) return NextResponse.json({ error: `Not enough credits. This costs ${cost}.`, gate: 'upgrade', cost }, { status: 402 })

    let result
    try {
      result = await runAction(actionId, {
        name: String(project.name ?? ''),
        files: (project.files ?? {}) as Record<string, { content?: string } | string>,
        publishedUrl: project.is_public ? (project.published_url ?? null) : null,
      }, { generate })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'The check could not run.', cost: 0 }, { status: 422 })
    }

    const { data: deducted, error: deductErr } = await admin.rpc('deduct_credits', { p_user_id: user.id, p_amount: cost })
    if (deductErr || deducted === null || deducted?.new_credits === undefined) return NextResponse.json({ error: 'Could not charge credits for this check.', gate: 'upgrade', cost }, { status: 402 })
    admin.from('credit_usage').insert({ user_id: user.id, amount: cost, reason: `dev-action:${actionId}`, credits_before: deducted.new_credits + cost, credits_after: deducted.new_credits }).then(() => {}, () => {})

    return NextResponse.json({ ...result, cost, creditsRemaining: deducted.new_credits })
  } catch (err) {
    console.error('[dev-actions/run]', err)
    return NextResponse.json({ error: 'Something went wrong running this check.' }, { status: 500 })
  }
}
