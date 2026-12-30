import { NextResponse, type NextRequest } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { decide, type DraftRow } from '@/lib/desk/agent'

export const maxDuration = 60

const ACTIONS = ['send', 'whatsapp', 'dismiss'] as const

/** Approve, open in WhatsApp, or dismiss one draft. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = Number((await params).id)
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data } = await admin.from('desk_drafts').select('*').eq('id', id).maybeSingle()
  const draft = data as DraftRow | null
  // Same answer for "no such draft" and "not your lead".
  const lead = draft ? await loadLead(admin, user, draft.contact_id) : null
  if (!draft || !lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const action = ACTIONS.find(a => a === body.action)
  if (!action) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  const r = await decide(admin, lead, draft, action, user, {
    subject: typeof body.subject === 'string' ? body.subject : undefined,
    body: typeof body.body === 'string' ? body.body : undefined,
  })
  return r.ok ? NextResponse.json({ message: r.message }) : NextResponse.json({ error: r.error }, { status: 409 })
}
