import { NextRequest, NextResponse } from 'next/server'
import { getDesk } from '@/lib/desk/server'
import { normalizeEmail } from '@/lib/crm/contact'
import { MARKETS } from '@/lib/desk/dialer'
import { agentNumber } from '@/lib/desk/plivo'

export const dynamic = 'force-dynamic'

/** Add someone to the sales team, or change them. Admins only: this is what grants access to lead data. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const email = normalizeEmail(String(body.email ?? ''))
  const name = String(body.name ?? '').trim().slice(0, 80)
  if (!email || !name) return NextResponse.json({ error: 'Add a name and a work email' }, { status: 400 })
  const member: Record<string, unknown> = { email, name, role: body.role === 'lead' ? 'lead' : 'sdr', active: body.active !== false }
  // Only what was sent, so saving a name never wipes someone's hours.
  if (typeof body.away === 'boolean') member.away = body.away
  if (body.phone !== undefined) {
    const phone = String(body.phone ?? '').trim()
    if (phone && !agentNumber(phone)) return NextResponse.json({ error: 'Give a 10-digit Indian mobile number' }, { status: 400 })
    member.phone = phone ? agentNumber(phone) : null
  }
  if (body.timezone !== undefined) {
    const zone = Object.values(MARKETS).find(w => w.tz === body.timezone)?.tz ?? null
    const start = Math.round(Number(body.work_start ?? 9)), end = Math.round(Number(body.work_end ?? 18))
    if (zone && !(start >= 0 && end <= 24 && start < end)) return NextResponse.json({ error: 'Those hours do not look right' }, { status: 400 })
    Object.assign(member, { timezone: zone, work_start: zone ? start : null, work_end: zone ? end : null })
  }
  const { data, error } = await admin.from('sales_team').upsert(member, { onConflict: 'email' }).select('*').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // Switched off: their open leads go back to the unassigned pile.
  if (member.active === false) {
    const freed = await admin.from('crm_contacts').update({ owner_email: null, updated_at: new Date().toISOString() }).eq('owner_email', email).not('stage', 'in', '(won,lost)')
    if (freed.error) return NextResponse.json({ error: `Switched off, but their leads were not freed: ${freed.error.message}` }, { status: 500 })
  }
  return NextResponse.json({ member: data })
}
