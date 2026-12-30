import { NextRequest, NextResponse } from 'next/server'
import { getDesk } from '@/lib/desk/server'
import { detailsPatch } from '@/lib/desk/rules'
import { isOwnedEmail, normalizeEmail, normalizePhone } from '@/lib/crm/contact'

export const dynamic = 'force-dynamic'

/** An SDR adds a lead they found. It is assigned to them. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>

  const r = detailsPatch({ name: body.name ?? '', company: body.company, phone: body.phone, email: body.email, need: body.need })
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })
  const email = normalizeEmail(r.patch.email as string | null)
  const phone = normalizePhone(r.patch.phone as string | null)
  if (!email && !phone) return NextResponse.json({ error: 'Add a phone number or an email' }, { status: 400 })
  if (isOwnedEmail(email)) return NextResponse.json({ error: 'That is one of our own addresses' }, { status: 400 })

  // The same person twice would mean two SDRs calling them.
  for (const [col, v] of [['email', email], ['phone_norm', phone]] as const) {
    if (!v) continue
    const { data, error } = await admin.from('crm_contacts').select('id').eq(col, v).limit(1)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (data?.length) return NextResponse.json({ error: 'This person is already in the CRM. Ask your team lead to assign them to you.' }, { status: 409 })
  }

  const { data, error } = await admin.from('crm_contacts')
    .insert({ ...r.patch, source: 'manual', segment: 'business', stage: 'new', owner_email: user.email })
    .select('*').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await admin.from('crm_activities').insert({ contact_id: data.id, kind: 'system', summary: 'Lead added', by: user.email })
  return NextResponse.json({ lead: data })
}
