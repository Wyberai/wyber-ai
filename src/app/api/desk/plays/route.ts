import { NextRequest, NextResponse } from 'next/server'
import { getDesk } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { PLAY, readSteps } from '@/lib/desk/plays'
import { loadPlays } from '@/lib/desk/outbound'

/** A team lead rewrites an email or sets whether it is off, offered or sent by itself. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || !seesAll(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const key = String(body.key ?? '')
  if (!PLAY.has(key)) return NextResponse.json({ error: 'Unknown email' }, { status: 400 })
  const play = (await loadPlays(admin)).find(p => p.key === key)!
  const mode = body.mode === undefined ? play.mode : String(body.mode)
  if (!['off', 'ask', 'auto'].includes(mode)) return NextResponse.json({ error: 'Unknown setting' }, { status: 400 })
  const steps = body.steps === undefined ? play.steps : readSteps(body.steps)
  if (!steps) return NextResponse.json({ error: 'Each email needs a subject, words and a delay of 0 to 365 days' }, { status: 400 })
  const whatsapp = body.whatsapp === undefined ? play.whatsapp : String(body.whatsapp).slice(0, 1000)
  const { error } = await admin.from('desk_plays').upsert({ key, mode, steps, whatsapp, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
