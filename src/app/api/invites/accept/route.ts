import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { acceptInvite } from '@/lib/collaborator-invites'

// The Accept button on /invite/[id]/[token]. A plain form post, so it answers with a redirect.
export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const form = await req.formData().catch(() => null)
  const id = String(form?.get('id') ?? '')
  const token = String(form?.get('token') ?? '')
  if (!id || !token) return NextResponse.json({ error: 'Missing invitation' }, { status: 400 })

  const result = await acceptInvite(await createAdminClient(), user, id, token)
  // A refused invite goes back to its page, which explains why.
  const to = result.ok ? `/project/${result.projectId}` : `/invite/${encodeURIComponent(id)}/${encodeURIComponent(token)}`
  return NextResponse.redirect(new URL(to, req.url), 303)
}
