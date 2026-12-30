import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadLead } from '@/lib/desk/server'
import { detailsPatch } from '@/lib/desk/rules'

/** Save what was learned about a lead. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const lead = await loadLead(admin, user, (await params).id)
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const r = detailsPatch(body)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })

  const { data, error } = await admin.from('crm_contacts').update(r.patch).eq('id', lead.id).select('*').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ lead: data })
}
