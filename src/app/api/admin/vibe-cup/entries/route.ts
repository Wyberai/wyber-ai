import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'

// Entries hold people's names and email addresses, so both actions are for admins only.
async function isAdmin(): Promise<boolean> {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  return !!user && isAdminEmail(user.email)
}


export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const db = createServiceClient()
  const { data, error } = await db
    .from('vibe_cup_entries')
    .select('id, name, email, app_name, description, demo_url, project_url, vote_count, is_approved, award, created_at')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: 'Failed' }, { status: 500 })
  return NextResponse.json(data ?? [])
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await req.json().catch(() => ({})) as { id?: string; is_approved?: boolean; award?: string | null }
  const { id } = body
  // Only what the admin screen changes: never whatever else the request happens to contain.
  const patch: { is_approved?: boolean; award?: string | null } = {}
  if (typeof body.is_approved === 'boolean') patch.is_approved = body.is_approved
  if (body.award === null || (typeof body.award === 'string' && body.award.length <= 60)) patch.award = body.award
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const db = createServiceClient()
  const { error } = await db.from('vibe_cup_entries').update(patch).eq('id', id)
  if (error) return NextResponse.json({ error: 'Failed' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
