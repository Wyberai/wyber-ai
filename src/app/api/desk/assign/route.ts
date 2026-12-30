import { NextRequest, NextResponse } from 'next/server'
import { getDesk, isId } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { normalizeEmail } from '@/lib/crm/contact'

/** Give leads to an SDR, or take them back (owner: ''). Team leads and admins. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || !seesAll(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(isId) : []
  if (!ids.length || ids.length > 500) return NextResponse.json({ error: 'Pick between 1 and 500 leads' }, { status: 400 })

  let owner: string | null = null
  if (body.owner) {
    owner = normalizeEmail(String(body.owner))
    const { data } = owner ? await admin.from('sales_team').select('active').eq('email', owner).maybeSingle() : { data: null }
    if (!data?.active) return NextResponse.json({ error: 'That person is not on the sales team' }, { status: 400 })
  }
  const { error } = await admin.from('crm_contacts').update({ owner_email: owner, updated_at: new Date().toISOString() }).in('id', ids)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ assigned: ids.length, owner })
}
