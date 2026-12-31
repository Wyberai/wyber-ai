import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getDesk, isId, loadCallStats, loadLeads } from '@/lib/desk/server'
import { loadTasks, withSequenceCalls } from '@/lib/desk/cadence'
import { powerQueue, roomFor, type Provider } from '@/lib/desk/power'
import * as twilio from '@/lib/desk/twilio'
import * as plivo from '@/lib/desk/plivo'

const bad = (error: string, status = 409) => NextResponse.json({ error }, { status })

interface Mine { id: string; sid: string; by: string; status: string; provider: Provider; request_id: string | null }

/** Where the current call has got to. */
export async function GET(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return bad('Unauthorized', 401)
  const id = req.nextUrl.searchParams.get('call') ?? ''
  if (!isId(id)) return bad('Not found', 404)
  const row = (await admin.from('desk_calls').select('status').eq('id', id).eq('by', user.email).maybeSingle()).data as { status: string } | null
  return row ? NextResponse.json({ status: row.status }) : bad('Not found', 404)
}

/** start (India: ring my phone into my room), next (ring the next person), drop (end the call with them). */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return bad('Unauthorized', 401)
  const body = await req.json().catch(() => ({})) as { action?: string; provider?: string; callId?: string; skip?: unknown }
  const provider: Provider = body.provider === 'plivo' ? 'plivo' : 'twilio'
  if (provider === 'plivo' ? !plivo.plivoReady() : !twilio.callingReady()) return bad('Calling is not set up for this country yet.')
  const room = roomFor(user.email)
  const base = plivo.appBase(req.nextUrl.origin)

  try {
    if (body.action === 'start') {
      if (provider === 'twilio') return NextResponse.json({ ok: true })
      const me = (await admin.from('sales_team').select('phone').eq('email', user.email).maybeSingle()).data as { phone: string | null } | null
      const phone = plivo.agentNumber(me?.phone)
      if (!phone) return bad('Ask your admin to add your Indian mobile number on the Team page.')
      await plivo.ringRoom(phone, base, room)
      return NextResponse.json({ ok: true })
    }

    if (body.action === 'drop') {
      const id = String(body.callId ?? '')
      const row = isId(id) ? (await admin.from('desk_calls').select('*').eq('id', id).eq('by', user.email).maybeSingle()).data as Mine | null : null
      if (!row) return bad('Not found', 404)
      if (row.provider === 'twilio') { if (!row.sid.startsWith('waiting-')) await twilio.endCall(row.sid) }
      else if (row.status === 'in-progress') await plivo.endCall(row.sid, false)
      else if (row.request_id) await plivo.endCall(row.request_id, true)
      // A cancelled call may never be reported, so it is closed here.
      if (row.status === 'waiting' || row.status === 'ringing') await admin.from('desk_calls').update({ status: 'canceled', duration_s: 0 }).eq('id', row.id)
      return NextResponse.json({ ok: true })
    }

    if (body.action !== 'next') return bad('Unknown action', 400)
    if (!await (provider === 'plivo' ? plivo.roomLive(room) : twilio.roomLive(room))) {
      return NextResponse.json({ waiting: true })
    }
    // One line for each SDR: nothing new while a call of theirs is still going.
    const busy = await admin.from('desk_calls').select('id').eq('by', user.email).in('status', ['waiting', 'ringing', 'in-progress']).gte('created_at', new Date(Date.now() - 2 * 60_000).toISOString()).limit(1)
    if (busy.data?.length) return NextResponse.json({ waiting: true })

    const all = await loadLeads(admin, user)
    const mine = all.filter(l => !l.owner_email || l.owner_email.toLowerCase() === user.email)
    const stats = await loadCallStats(admin, mine.map(l => l.id))
    const rows = withSequenceCalls(mine, await loadTasks(admin, user).catch(() => [])).map(l => ({ ...l, ...(stats.get(l.id) ?? { tries: 0, today: 0, lastAt: null, lastOutcome: null }) }))
    const next = powerQueue(rows, provider, new Date(), Array.isArray(body.skip) ? body.skip.map(String).slice(0, 500) : [])[0]
    if (!next) return NextResponse.json({ done: true })

    const { data, error } = await admin.from('desk_calls').insert({ sid: `waiting-${randomUUID()}`, provider, contact_id: next.id, by: user.email, status: 'waiting' }).select('id').single()
    if (error) return bad(error.message, 500)
    try {
      const ref = await (provider === 'plivo' ? plivo.ringLead(next.number, base, data.id) : twilio.ringLead(next.number, base, data.id))
      await admin.from('desk_calls').update(provider === 'plivo' ? { request_id: ref } : { sid: ref }).eq('id', data.id)
    } catch (e) {
      await admin.from('desk_calls').update({ status: 'failed' }).eq('id', data.id)
      throw e
    }
    return NextResponse.json({ callId: data.id, lead: { id: next.id, name: next.name, company: next.company, need: next.need ?? null, number: next.number } })
  } catch (e) {
    return bad(e instanceof Error ? e.message : 'The call could not be made', 502)
  }
}
