// Once a day: is every switched-on connection still signed in? If a service has cut one off, the owner is told before
// customers' entries go missing for long.
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { readChoices, FORMS_SERVICE, type DestinationId } from '@/lib/app-connect/destinations'
import { activeToolkits, tellOwner } from '@/lib/app-connect/server'

export const maxDuration = 300

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = await createAdminClient()
  const { data: rows, error } = await db.from('project_connectors').select('project_id, user_id, config').eq('service', FORMS_SERVICE).limit(2000)
  if (error) return NextResponse.json({ error: 'Could not read connections' }, { status: 500 })
  const byUser = new Map<string, Set<string>>()
  let checked = 0, told = 0
  for (const row of rows ?? []) {
    const wanted = Object.entries(readChoices(row.config)).filter(([, c]) => c?.on).map(([id]) => id as DestinationId)
    if (!wanted.length) continue
    try {
      if (!byUser.has(row.user_id)) byUser.set(row.user_id, await activeToolkits(row.user_id))
    } catch (e) {
      // Composio itself being unreachable is not the owner's connection breaking.
      console.error('[connection-health] could not check', e)
      continue
    }
    for (const id of wanted) {
      checked++
      if (!byUser.get(row.user_id)!.has(id) && await tellOwner(db, row.user_id, row.project_id, id, 'sign-in no longer active')) told++
    }
  }
  return NextResponse.json({ ok: true, checked, told })
}
