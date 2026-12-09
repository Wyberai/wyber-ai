import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { mobileBackendEnabled } from '@/lib/mobile-backend/flag'
import { sendPush } from '@/lib/mobile-backend/handler'
import { supabaseStore } from '@/lib/mobile-backend/store'

// The owner of a phone app sends a notification to everyone who has signed in to it. Needs the owner's WyberAi session. Off unless MOBILE_BACKEND=on.
export async function POST(req: NextRequest) {
  if (!mobileBackendEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!rateLimit(`mb-notify:${user.id}`, 10, 3_600_000).allowed) return NextResponse.json({ error: 'Too many notifications. Try again later.' }, { status: 429 })
  const b = (await req.json().catch(() => ({}))) as { projectId?: string; title?: string; body?: string; url?: string }
  const title = String(b.title ?? '').trim(), body = String(b.body ?? '').trim()
  if (!b.projectId || !title || !body) return NextResponse.json({ error: 'Add a title and a message.' }, { status: 400 })
  const admin = await createAdminClient()
  const { canEditProject } = await import('@/lib/project-access')
  if (!(await canEditProject(admin, user.id, b.projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const tokens = await supabaseStore(admin, () => '').pushTokens(b.projectId)
  const sent = await sendPush(tokens, { title, body, url: b.url })
  return NextResponse.json({ ok: true, phones: tokens.length, sent })
}
