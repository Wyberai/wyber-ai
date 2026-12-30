import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { dialable, marketNow } from '@/lib/desk/dialer'
import { doNotCall } from '@/lib/desk/rules'
import { accessToken, callingReady } from '@/lib/desk/twilio'

/** A pass to ring one lead from the browser. Refused for anyone who may not be rung now. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { leadId, room } = await req.json().catch(() => ({})) as { leadId?: string; room?: boolean }
  // Waiting in one's own power dialer room names no lead.
  if (room) return callingReady() ? NextResponse.json({ token: accessToken(user.email) }) : NextResponse.json({ error: 'Browser calling is not set up yet.' }, { status: 409 })
  const lead = await loadLead(admin, user, String(leadId ?? ''))
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!callingReady()) return NextResponse.json({ error: 'Browser calling is not set up yet.' }, { status: 409 })
  if (doNotCall(lead)) return NextResponse.json({ error: 'This person asked not to be called.' }, { status: 409 })
  const to = dialable(lead.phone, lead.country)
  if (!to || to.market !== 'US') return NextResponse.json({ error: 'Browser calling is for US and Canada numbers. Use your phone for this one.' }, { status: 409 })
  if (!marketNow('US', new Date()).open) return NextResponse.json({ error: 'It is outside calling hours for them.' }, { status: 409 })
  return NextResponse.json({ token: accessToken(user.email), leadId: lead.id })
}
