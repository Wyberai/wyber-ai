// Which view this account uses. It is saved on the account (the sign-in record's own settings, so no database change), and
// follows the person to other devices. It only decides what is on screen, so it is theirs to change.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const isMode = (v: unknown): v is 'simple' | 'developer' => v === 'simple' || v === 'developer'

/**
 * Someone already using GitHub or Supabase starts in Developer mode, so nothing they use disappears. Everyone else starts
 * in General. If this cannot be checked, nothing is decided: the answer is not saved and is asked again next time.
 */
async function startingMode(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<'simple' | 'developer' | null> {
  const [github, supa] = await Promise.all([
    supabase.from('github_connections').select('user_id').eq('user_id', userId).limit(1),
    supabase.from('project_connectors').select('service').eq('user_id', userId).in('service', ['supabase', 'supabase-oauth']).limit(1),
  ])
  if (github.data?.length || supa.data?.length) return 'developer'
  return github.error || supa.error ? null : 'simple'
}

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const saved = user.user_metadata?.view_mode
  if (isMode(saved)) return NextResponse.json({ mode: saved })
  const mode = await startingMode(supabase, user.id)
  if (!mode) return NextResponse.json({ mode: null })
  // Saved once, so the view does not change later just because a connection was added or removed.
  const { error } = await supabase.auth.updateUser({ data: { view_mode: mode } })
  if (error) console.warn('[view-mode] starting view not saved:', error.message)
  return NextResponse.json({ mode })
}

export async function PUT(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { mode?: unknown } | null
  if (!isMode(body?.mode)) return NextResponse.json({ error: 'Unknown view' }, { status: 400 })
  const { error } = await supabase.auth.updateUser({ data: { view_mode: body.mode } })
  if (error) return NextResponse.json({ error: 'Could not save your choice. Please try again.' }, { status: 500 })
  return NextResponse.json({ mode: body.mode })
}
