// The owner's side: which services are signed in, and which of them receive this app's form entries. Owner only:
// the entries go into the owner's own accounts, so no collaborator may choose that.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { DESTINATIONS, destination, readChoices, FORMS_SERVICE } from '@/lib/app-connect/destinations'
import { activeToolkits } from '@/lib/app-connect/server'

async function owner(projectId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const db = await createAdminClient()
  const { data: project } = await db.from('projects').select('id, user_id, published_url').eq('id', projectId).maybeSingle()
  if (!project || project.user_id !== user.id) return { error: NextResponse.json({ error: 'Only the project’s owner can connect services to it.' }, { status: 403 }) }
  const { data: row } = await db.from('project_connectors').select('config').eq('project_id', projectId).eq('user_id', user.id).eq('service', FORMS_SERVICE).maybeSingle()
  return { user, db, project, choices: readChoices(row?.config) }
}

async function signedIn(userId: string): Promise<Set<string> | null> {
  try { return await activeToolkits(userId) } catch { return null }
}

export async function GET(req: NextRequest) {
  const who = await owner(req.nextUrl.searchParams.get('projectId') ?? '')
  if (who.error) return who.error
  const active = await signedIn(who.user.id)
  if (!active) return NextResponse.json({ error: 'Sign-in connections are not available right now.' }, { status: 503 })
  return NextResponse.json({
    published: !!who.project.published_url,
    destinations: DESTINATIONS.map(d => ({ id: d.id, name: d.name, does: d.does, ask: d.ask ? { label: d.ask.label, placeholder: d.ask.placeholder } : null, signedIn: active.has(d.id), on: who.choices[d.id]?.on === true, value: d.ask ? who.choices[d.id]?.[d.ask.setting] ?? '' : '' })),
  })
}

export async function PUT(req: NextRequest) {
  const body = (await req.json().catch(() => null)) ?? {}
  const who = await owner(String(body.projectId ?? ''))
  if (who.error) return who.error
  const d = destination(String(body.destination ?? ''))
  if (!d) return NextResponse.json({ error: 'Unknown service.' }, { status: 400 })
  const on = body.on === true
  const value = d.ask ? d.ask.read(String(body.value ?? '')) : null
  if (on && d.ask && !value) return NextResponse.json({ error: `${d.ask.label} does not look right.` }, { status: 400 })
  if (on) {
    const active = await signedIn(who.user.id)
    if (!active?.has(d.id)) return NextResponse.json({ error: `Sign in to ${d.name} first.` }, { status: 400 })
  }
  const destinations = { ...who.choices, [d.id]: { on, ...(d.ask && value ? { [d.ask.setting]: value } : {}) } }
  // The same columns every other connection saves. This row holds no key; the column is filled because the live table
  // refused the save without it (9 Dec 2026, first real use: "Could not save that").
  const { error } = await who.db.from('project_connectors').upsert(
    { project_id: who.project.id, user_id: who.user.id, service: FORMS_SERVICE, api_key: '', config: { destinations }, connected_at: new Date().toISOString() },
    { onConflict: 'project_id,service' },
  )
  if (error) {
    console.error('[project-forms] could not save the choice:', error.code, error.message)
    return NextResponse.json({ error: `Could not save that${error.code ? ` (code ${error.code})` : ''}.` }, { status: 500 })
  }
  return NextResponse.json({ saved: true, on, published: !!who.project.published_url })
}
