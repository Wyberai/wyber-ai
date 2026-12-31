// Called by a visitor's browser from a customer's app, so it has no sign-in. What protects the owner's credits: their own switch
// and daily limit, a limit per visitor, short questions and answers, and instructions that keep answers to the app's business.
import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { rateLimit } from '@/lib/rate-limit'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { ANSWERS_PER_CREDIT, appAiOn, appAiSystem, clampDaily, MAX_ANSWER_TOKENS, MAX_PROMPT, visitorDaily } from '@/lib/app-ai'

export const maxDuration = 60

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: CORS })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(req: NextRequest) {
  if (!appAiOn()) return say({ error: 'Not found' }, 404)
  const body = await req.json().catch(() => null)
  const projectId = String(body?.projectId ?? '')
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  if (!UUID.test(projectId) || !prompt) return say({ error: 'Nothing was asked.' }, 400)
  if (prompt.length > MAX_PROMPT) return say({ error: 'That is too long. Please make it shorter.' }, 400)
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!rateLimit(`app-ai:${projectId}:${ip}`, 8, 60_000).allowed) return say({ error: 'Too many questions at once. Wait a minute.' }, 429)

  const admin = createServiceClient()
  const { data: settings } = await admin.from('project_app_ai').select('enabled, daily_limit, instructions').eq('project_id', projectId).maybeSingle()
  if (!settings?.enabled) return say({ error: 'AI is not switched on for this app.' }, 403)
  // The address is stored only as a fingerprint.
  const visitor = createHash('sha256').update(`${projectId}:${ip}`).digest('hex').slice(0, 24)
  if (!(await rateLimitDb(`app-ai-visitor:${visitor}`, visitorDaily(clampDaily(settings.daily_limit)), 86_400_000)).allowed) return say({ error: 'You have asked all you can today. Please try tomorrow.' }, 429)
  if (!(await rateLimitDb(`app-ai-day:${projectId}`, clampDaily(settings.daily_limit), 86_400_000)).allowed) return say({ error: 'This app has answered all it can today. Please try tomorrow.' }, 429)
  const { data: project } = await admin.from('projects').select('name').eq('id', projectId).maybeSingle()
  if (!project) return say({ error: 'Not found' }, 404)

  const { data: taken, error } = await admin.rpc('app_ai_take', { p_project: projectId, p_block: ANSWERS_PER_CREDIT })
  // The visitor is not told about the owner's balance.
  if (error || taken !== 'ok') return say({ error: 'The assistant is not available right now.' }, 503)
  try {
    const anthropic = createAnthropic('app/api/public/app-ai', { apiKey: process.env.ANTHROPIC_API_KEY! })
    const res = await anthropic.messages.create({ model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: MAX_ANSWER_TOKENS, system: appAiSystem(String(project.name ?? 'this app'), String(settings.instructions ?? '')), messages: [{ role: 'user', content: prompt }] })
    const answer = res.content.map(b => (b.type === 'text' ? b.text : '')).join('').trim()
    if (answer) return say({ answer })
  } catch { /* told below */ }
  await admin.rpc('app_ai_give_back', { p_project: projectId })
  return say({ error: 'No answer came back. Please try again.' }, 502)
}
