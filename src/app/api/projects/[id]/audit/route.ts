// The owner reading what has been done to their project. 404 unless AUDIT_LOG=on. Read with the caller's own sign-in, so the
// database's rule (owner only) applies as well as the check here.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { AUDIT_WORDS, auditOn, type AuditAction } from '@/lib/audit'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!auditOn()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { id } = await params
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: project } = await db.from('projects').select('id').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data, error } = await db.from('project_audit').select('action, detail, at').eq('project_id', id).order('at', { ascending: false }).limit(100)
  if (error) return NextResponse.json({ error: 'The activity log could not be read.' }, { status: 500 })
  return NextResponse.json({ entries: (data ?? []).map(e => ({ at: e.at, what: AUDIT_WORDS[e.action as AuditAction] ?? e.action, detail: Object.values(e.detail ?? {}).join(', ') })) })
}
