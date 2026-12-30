import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadTeam } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { collectRuns, readQuery, SOURCES, startRun, type Source } from '@/lib/desk/research'
import { normalizeEmail } from '@/lib/crm/contact'

export const maxDuration = 300

/** Start a lead search, or (collect: true) bring in the ones that have finished. */
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || !seesAll(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  try {
    if (body.collect) return NextResponse.json({ done: await collectRuns(admin) })
    const source = String(body.source ?? '') as Source
    if (!(SOURCES as readonly string[]).includes(source)) return NextResponse.json({ error: 'Pick a source' }, { status: 400 })
    const wanted = Array.isArray(body.owners) ? body.owners.map(o => normalizeEmail(String(o))) : []
    const owners = (await loadTeam(admin)).map(m => m.email).filter(e => wanted.includes(e))
    await startRun(admin, source, readQuery(body), owners, user.email)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'The search failed' }, { status: 502 })
  }
}
