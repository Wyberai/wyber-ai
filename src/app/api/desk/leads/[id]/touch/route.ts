import { NextResponse, type NextRequest } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { doNotCall } from '@/lib/desk/rules'
import { markAnswered } from '@/lib/desk/inbound'

/** The SDR opened WhatsApp for this lead. We cannot see whether they pressed send, and the history says only that. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const lead = await loadLead(admin, user, (await params).id)
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (doNotCall(lead)) return NextResponse.json({ error: 'This person asked not to be contacted' }, { status: 409 })
  const { data, error } = await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'whatsapp', summary: 'Opened WhatsApp with a message', by: user.email })
    .select('id, created_at, kind, summary, by, outcome, duration_min').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await markAnswered(admin, lead)
  return NextResponse.json({ activity: data })
}
