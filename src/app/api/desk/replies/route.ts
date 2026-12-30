import { NextResponse } from 'next/server'
import { getDesk } from '@/lib/desk/server'
import { syncOptOuts, syncReplies } from '@/lib/desk/outbound'

export const maxDuration = 120

/** "Check for replies now", for anyone on the desk. */
export async function POST() {
  const { user, admin } = await getDesk()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await syncOptOuts(admin)
    return NextResponse.json(await syncReplies(admin))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read replies' }, { status: 502 })
  }
}
