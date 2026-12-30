import { NextRequest, NextResponse } from 'next/server'
import { getDesk, isId } from '@/lib/desk/server'

/** An admin records what the month costs (salaries, tools, bought leads). */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  if (b.remove) {
    if (!isId(String(b.remove))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const { error } = await admin.from('desk_costs').delete().eq('id', String(b.remove))
    return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true })
  }
  const month = String(b.month ?? '')
  const label = String(b.label ?? '').trim().slice(0, 120)
  const amount = Number(b.amount)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !label || !(amount > 0) || amount > 10_000_000) {
    return NextResponse.json({ error: 'Give a month, what it was for and an amount in US dollars' }, { status: 400 })
  }
  const { error } = await admin.from('desk_costs').insert({ month: `${month}-01`, label, amount_usd: amount })
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true })
}
