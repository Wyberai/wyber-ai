import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { rateLimit } from '@/lib/rate-limit'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { cleanAsk, cleanEntry, ENTRY_SYSTEM, entryMessage, entryTool, voiceEntryOffered } from '@/lib/voice-entry/entry'

// Open to anyone on purpose: it is called from inside a customer's app, which has no WyberAi session. It spends money on every call, so it
// answers only for a project whose saved code takes spoken entries, a few times a minute per visitor and 100 times a day per app.
// Nothing is charged to the owner yet: the price is the founder's call before NEXT_PUBLIC_VOICE_ENTRY is switched on for everyone.

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
const reply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: CORS })

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params
  if (!voiceEntryOffered() || !/^[0-9a-f-]{36}$/i.test(projectId)) return reply(404, { error: 'Speaking entries is not available.' })
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  if (!rateLimit(`app-voice:${ip}`, 15, 60_000).allowed) return reply(429, { error: 'Too many at once. Wait a minute.' })
  const raw = await req.text()
  const ask = raw.length <= 30_000 ? cleanAsk(safeJson(raw)) : null
  if (!ask) return reply(400, { error: 'Say or type the entry first.' })

  try {
    const admin = await createAdminClient()
    const { data: project } = await admin.from('projects').select('files').eq('id', projectId).maybeSingle()
    const files = (project?.files ?? {}) as Record<string, { content?: string } | string>
    const uses = Object.entries(files).some(([path, v]) => !path.endsWith('wyber-store.ts') && /\breadEntry\s*\(/.test(typeof v === 'string' ? v : v?.content ?? ''))
    if (!uses) return reply(404, { error: 'Speaking entries is not available.' })
    if (!(await rateLimitDb(`app-voice:${projectId}`, 100, 86_400_000)).allowed) return reply(429, { error: "Today's limit for spoken entries is used up. Add it by hand." })

    const res = await createAnthropic('app-voice').messages.create({
      model: CHEAP_MODEL,
      max_tokens: 800,
      thinking: CHEAP_THINKING,
      system: ENTRY_SYSTEM,
      tools: [entryTool(ask.fields)],
      tool_choice: { type: 'tool', name: 'report_entry' },
      messages: [{ role: 'user', content: entryMessage(ask) }],
    })
    const block = res.content.find(b => b.type === 'tool_use')
    const entry = cleanEntry(block && 'input' in block ? block.input : null, ask.fields)
    return entry ? reply(200, entry) : reply(422, { error: 'That did not sound like an entry. Try saying it again.' })
  } catch (e) {
    console.error('[app-voice]', e)
    return reply(502, { error: 'That did not work. Try again.' })
  }
}

function safeJson(raw: string): unknown {
  try { return JSON.parse(raw) } catch { return null }
}
