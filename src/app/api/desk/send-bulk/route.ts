import { NextRequest, NextResponse } from 'next/server'
import { getDesk } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { bulkStart } from '@/lib/desk/bulk'

export const maxDuration = 300

/** Queue the first-contact emails for the next batch of new leads. Team leads and admins. */
export async function POST(_req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || !seesAll(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json(await bulkStart(admin, user))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Nothing was queued' }, { status: 502 })
  }
}
