import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { MAX_USER_RULES } from '@/lib/user-rules'

// The signed-in user's own rules. Uses the session client, so row-level security applies as well.

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase.from('user_rules').select('content, enabled').eq('user_id', user.id).maybeSingle()
  // "Not available" (for example before the table exists) must never look like "you have no rules": the editor would
  // then offer an empty box whose first save replaces what is there.
  if (error) return NextResponse.json({ available: false })
  return NextResponse.json({ available: true, content: data?.content ?? '', enabled: data?.enabled ?? true })
}

export async function PUT(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (typeof body?.content !== 'string' || typeof body?.enabled !== 'boolean') return NextResponse.json({ error: 'content and enabled are required' }, { status: 400 })
  if (body.content.length > MAX_USER_RULES) return NextResponse.json({ error: `Rules can be at most ${MAX_USER_RULES} characters` }, { status: 400 })

  const { error } = await supabase.from('user_rules').upsert({ user_id: user.id, content: body.content, enabled: body.enabled, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) return NextResponse.json({ error: 'Could not save your rules' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
