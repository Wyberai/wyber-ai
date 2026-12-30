import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getDesk, loadLead } from '@/lib/desk/server'
import { agentNumber, appBase, browserToken, indiaBlock, plivoBrowser, plivoReady, ringAgent } from '@/lib/desk/plivo'

const no = (error: string, status = 409) => NextResponse.json({ error }, { status })

/** Start a recorded call to an Indian lead: ring the SDR's phone, or give their browser a pass. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return no('Unauthorized', 401)
  const { leadId, browser } = await req.json().catch(() => ({})) as { leadId?: string; browser?: boolean }
  const lead = await loadLead(admin, user, String(leadId ?? ''))
  if (!lead) return no('Not found', 404)
  if (!plivoReady()) return no('India calling is not set up yet.')
  const blocked = indiaBlock(lead)
  if (blocked) return no(blocked)

  const inBrowser = browser === true && plivoBrowser()
  const me = (await admin.from('sales_team').select('phone').eq('email', user.email).maybeSingle()).data as { phone: string | null } | null
  const phone = agentNumber(me?.phone)
  if (!inBrowser && !phone) return no('Ask your admin to add your Indian mobile number on the Team page.')

  // One press, one call: a double click must not ring the phone twice.
  const recent = await admin.from('desk_calls').select('id').eq('by', user.email).eq('status', 'waiting').gte('created_at', new Date(Date.now() - 45_000).toISOString()).limit(1)
  if (recent.data?.length) return no('A call is already being started.')
  const { data, error } = await admin.from('desk_calls').insert({ sid: `waiting-${randomUUID()}`, provider: 'plivo', contact_id: lead.id, by: user.email, status: 'waiting' }).select('id').single()
  if (error) return no(error.message, 500)

  try {
    if (inBrowser) return NextResponse.json({ token: await browserToken(), callId: data.id })
    await ringAgent(phone!, appBase(req.nextUrl.origin), data.id)
    return NextResponse.json({ ringing: true })
  } catch (e) {
    await admin.from('desk_calls').update({ status: 'failed' }).eq('id', data.id)
    return no(e instanceof Error ? e.message : 'The call could not be started', 502)
  }
}
