import { NextRequest, NextResponse } from 'next/server'
import { getDesk, isId } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { readScores, SCRIPTS } from '@/lib/desk/training'

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const done = (error: { message: string } | null) => (error ? bad(error.message, 500) : NextResponse.json({ ok: true }))

/** Practice marks (anyone, their own); script wording, targets and call scores (team lead). */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return bad('Unauthorized', 401)
  const body = await req.json().catch(() => ({})) as Record<string, unknown>

  if (body.action === 'practice') {
    const key = String(body.objection ?? '')
    if (!SCRIPTS.some(s => s.key === key && s.kind === 'objection')) return bad('Unknown objection')
    const { error } = await admin.from('desk_practice').insert({ by: user.email, objection: key, ok: body.ok === true })
    return done(error)
  }
  if (!seesAll(user)) return bad('Unauthorized', 401)

  if (body.action === 'script') {
    const key = String(body.key ?? '')
    const words = String(body.body ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000)
    if (!SCRIPTS.some(s => s.key === key) || !words) return bad('Write the words first')
    const { error } = await admin.from('desk_scripts').upsert({ key, body: words, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    return done(error)
  }
  if (body.action === 'targets') {
    const n = (v: unknown) => { const x = Math.round(Number(v)); return x >= 0 && x <= 2000 ? x : null }
    const t = { calls_per_day: n(body.calls_per_day), connects_per_day: n(body.connects_per_day), meetings_per_week: n(body.meetings_per_week) }
    if (Object.values(t).some(v => v === null)) return bad('Targets must be numbers from 0 to 2000')
    const { error } = await admin.from('desk_targets').upsert({ id: 1, ...t }, { onConflict: 'id' })
    return done(error)
  }
  if (body.action === 'score') {
    const id = String(body.callId ?? '')
    const scores = readScores(body.scores)
    if (!isId(id) || !scores) return bad('Mark every line from 1 to 5')
    const call = (await admin.from('desk_calls').select('by').eq('id', id).maybeSingle()).data as { by: string } | null
    if (!call) return bad('Call not found', 404)
    const { error } = await admin.from('desk_scores').upsert({ call_id: id, sdr: call.by, by: user.email, scores, comment: String(body.comment ?? '').trim().slice(0, 1000) || null }, { onConflict: 'call_id' })
    return done(error)
  }
  return bad('Unknown action')
}
