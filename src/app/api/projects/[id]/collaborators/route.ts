import { afterAnswer } from '@/lib/after-answer'
import { isInternalSecret } from '@/lib/internal-auth'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { holidayLockResponse } from '@/lib/offers/holiday-server'
import { sendTeamInviteEmail as sendCollaboratorInviteEmail } from '@/lib/email'
import { invitePath } from '@/lib/collaborator-invites'
import { recordAudit } from '@/lib/audit'

type Params = { params: Promise<{ id: string }> }

// GET — list collaborators for this project
export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = createServiceClient()
  const { data: project } = await db.from('projects').select('id').eq('id', id).eq('user_id', user.id).single()
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data, error } = await db
    .from('project_collaborators')
    .select('id, collaborator_email, role, status, invited_at, accepted_at')
    .eq('project_id', id)
    .order('invited_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ collaborators: data ?? [] })
}

// POST — invite a collaborator
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params

  // Internal callers (the MCP invite_collaborator tool) have no browser
  // session — same X-Scheduler-Secret/X-Scheduler-User-Id bypass as /api/publish.
  const schedulerSecret = req.headers.get('x-scheduler-secret')
  const schedulerUserId = req.headers.get('x-scheduler-user-id')
  const isInternalCall = !!schedulerUserId && isInternalSecret(schedulerSecret)

  let user: { id: string; email?: string }
  if (isInternalCall) {
    user = { id: schedulerUserId! }
  } else {
    const auth = await createClient()
    const { data: { user: cookieUser } } = await auth.auth.getUser()
    if (!cookieUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    user = cookieUser
  }

  const db = createServiceClient()
  const { data: project } = await db.from('projects').select('id, name').eq('id', id).eq('user_id', user.id).single()
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const locked = await holidayLockResponse(db, user.id)
  if (locked) return locked

  const body = await req.json() as { email?: string; role?: string }
  const email = (body.email ?? '').trim().toLowerCase()
  const role = body.role === 'viewer' ? 'viewer' : 'editor'

  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Valid email required' }, { status: 400 })
  }
  if (email === user.email?.toLowerCase()) {
    return NextResponse.json({ error: 'You cannot invite yourself' }, { status: 400 })
  }

  // Someone who already accepted keeps their access: sending again only changes the role.
  const { data: existing } = await db
    .from('project_collaborators')
    .select('id, status, owner_id')
    .eq('project_id', id)
    .eq('collaborator_email', email)
    .maybeSingle()
  const alreadyIn = existing?.status === 'accepted' && existing.owner_id === user.id

  const invitedAt = new Date().toISOString()
  const { data: saved, error } = alreadyIn
    ? await db.from('project_collaborators').update({ role }).eq('id', existing.id).select('id, invited_at').single()
    : await db
      .from('project_collaborators')
      .upsert({
        project_id: id,
        owner_id: user.id,
        collaborator_email: email,
        // Set when the invite is accepted, from the account that proves it owns this address.
        collaborator_id: null,
        role,
        status: 'pending',
        invited_at: invitedAt,
        accepted_at: null,
      }, { onConflict: 'project_id,collaborator_email', ignoreDuplicates: false })
      .select('id, invited_at')
      .single()

  if (error || !saved) return NextResponse.json({ error: error?.message ?? 'Could not save the invite' }, { status: 500 })

  // Fire invite email (best-effort)
  const senderName = user.email ?? 'A teammate'
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com'
  const link = alreadyIn ? `/project/${id}` : invitePath(saved.id, saved.invited_at)
  afterAnswer(sendCollaboratorInviteEmail(email, senderName, project.name, `${appUrl}${link}`).catch(() => {}))

  afterAnswer(recordAudit(id, user.id, 'collaborator.invite', { role }))
  return NextResponse.json({ collaborator: { id: saved.id }, invited: true })
}

// DELETE — remove a collaborator
export async function DELETE(req: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(req.url)
  const collaboratorId = url.searchParams.get('id')
  if (!collaboratorId) return NextResponse.json({ error: 'id param required' }, { status: 400 })

  const db = createServiceClient()
  const { error } = await db
    .from('project_collaborators')
    .delete()
    .eq('id', collaboratorId)
    .eq('project_id', id)
    .eq('owner_id', user.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  afterAnswer(recordAudit(id, user.id, 'collaborator.remove'))
  return NextResponse.json({ removed: true })
}
