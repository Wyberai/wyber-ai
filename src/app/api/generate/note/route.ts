// Hands a message to the build that is running, and waits to say whether the build picked it up. If it finished first, the
// editor keeps the message queued and sends it as usual.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { steerOn } from '@/lib/build-notes'

export const maxDuration = 90

export async function POST(req: NextRequest) {
  if (!steerOn()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!rateLimit(`build-note:${user.id}`, 10, 600_000).allowed) return NextResponse.json({ error: 'Too many at once.' }, { status: 429 })
  const body = await req.json().catch(() => null)
  const turnId = String(body?.turnId ?? '')
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 2000) : ''
  if (!/^[0-9a-f-]{36}$/i.test(turnId) || !note) return NextResponse.json({ error: 'Nothing to add.' }, { status: 400 })
  const db = createServiceClient()
  const { data: row, error } = await db.from('build_notes').insert({ turn_id: turnId, user_id: user.id, note }).select('id').single()
  if (error || !row) return NextResponse.json({ taken: false })
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 1000))
    const { data: now } = await db.from('build_notes').select('taken').eq('id', row.id).maybeSingle()
    if (now?.taken) return NextResponse.json({ taken: true })
    // The build writes this row when it is over, so nothing more will be picked up.
    const { data: done } = await db.from('generations').select('id').eq('id', turnId).maybeSingle()
    if (done) break
  }
  await db.from('build_notes').delete().eq('id', row.id).eq('taken', false)
  const { data: late } = await db.from('build_notes').select('taken').eq('id', row.id).maybeSingle()
  return NextResponse.json({ taken: !!late?.taken })
}
