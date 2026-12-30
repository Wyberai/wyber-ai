import { NextRequest, NextResponse } from 'next/server'
import { getDesk, loadTeam } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { shareOut } from '@/lib/desk/work'
import { csvToIncoming } from '@/lib/crm/csv'
import { applyPlan, loadContacts } from '@/lib/crm/db'
import { planSync } from '@/lib/crm/upsert'
import { normalizeEmail } from '@/lib/crm/contact'

export const maxDuration = 60
const MAX_BYTES = 4_000_000
const MAX_ROWS = 10_000

// A lead list uploaded by a team lead. People already in the CRM are matched by email or phone, never added twice and
// never moved to someone else. `dryRun` answers with the counts and writes nothing.
export async function POST(req: NextRequest) {
  const { user, admin } = await getDesk()
  if (!user || !seesAll(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const csv = typeof b.csv === 'string' ? b.csv : ''
  if (!csv.trim()) return NextResponse.json({ error: 'Choose a file or paste the list first' }, { status: 400 })
  if (csv.length > MAX_BYTES) return NextResponse.json({ error: 'File too large (4 MB at most). Split it.' }, { status: 413 })

  const source = String(b.source ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || 'upload'
  const country = typeof b.country === 'string' && b.country.trim() ? b.country.trim().slice(0, 60) : undefined
  const { incoming, unmapped } = csvToIncoming(csv, { source, country, segment: 'business' })
  if (!incoming.length) return NextResponse.json({ error: 'No rows found. The first line must be the column names.' }, { status: 400 })
  if (incoming.length > MAX_ROWS) return NextResponse.json({ error: `Too many rows (${MAX_ROWS} at most). Split the file.` }, { status: 413 })

  try {
    const wanted = Array.isArray(b.owners) ? b.owners.map(o => normalizeEmail(String(o))) : []
    const owners = wanted.length ? (await loadTeam(admin)).map(m => m.email).filter(e => wanted.includes(e)) : []
    if (wanted.length && owners.length !== wanted.length) return NextResponse.json({ error: 'Someone you picked is not on the sales team' }, { status: 400 })

    const plan = planSync(await loadContacts(admin), incoming)
    // A row with no phone and no email cannot be contacted, so it is not a lead.
    const reachable = plan.inserts.filter(r => r.email || r.phone_norm)
    const summary = {
      rows: incoming.length, added: reachable.length, alreadyThere: incoming.length - plan.inserts.length - plan.skipped.length,
      noContact: plan.inserts.length - reachable.length, ownAddresses: plan.skipped.filter(s => s.reason === 'owned').length,
      unreadable: plan.skipped.filter(s => s.reason === 'invalid').length, ignoredColumns: unmapped,
      shares: shareOut(reachable, owners).map(s => ({ owner: s.owner, count: s.items.length })),
    }
    if (b.dryRun) return NextResponse.json({ ...summary, saved: false })

    const inserts = owners.length ? shareOut(reachable, owners).flatMap(s => s.items.map(r => ({ ...r, owner_email: s.owner }))) : reachable
    const res = await applyPlan(admin, { ...plan, inserts })
    if (res.errors.length) return NextResponse.json({ error: `Saved ${res.inserted} of ${reachable.length}. ${res.errors[0]}` }, { status: 500 })
    return NextResponse.json({ ...summary, added: res.inserted, saved: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Upload failed' }, { status: 500 })
  }
}
