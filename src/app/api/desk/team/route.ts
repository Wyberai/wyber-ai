import { NextRequest, NextResponse } from 'next/server'
import { getDesk } from '@/lib/desk/server'
import { normalizeEmail } from '@/lib/crm/contact'

export const dynamic = 'force-dynamic'

/** Add someone to the sales team, or change them. Admins only: this is what grants access to lead data. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const email = normalizeEmail(String(body.email ?? ''))
  const name = String(body.name ?? '').trim().slice(0, 80)
  if (!email || !name) return NextResponse.json({ error: 'Add a name and a work email' }, { status: 400 })
  const member = { email, name, role: body.role === 'lead' ? 'lead' : 'sdr', active: body.active !== false }
  const { data, error } = await admin.from('sales_team').upsert(member, { onConflict: 'email' }).select('email, name, role, active').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ member: data })
}
