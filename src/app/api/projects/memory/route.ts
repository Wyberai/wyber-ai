import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { withoutSecrets } from '@/lib/project-files/build'

// What WyberAi remembers about one project: the person can read it, correct it, or empty it. The builder reads the
// same column on every build, so what is removed here is no longer sent.

const MAX_MEMORY = 2000

async function open(projectId: unknown) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const db = createServiceClient()
  if (typeof projectId !== 'string' || !projectId || !(await canEditProject(db, user.id, projectId))) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) }
  return { db, projectId }
}

export async function GET(req: NextRequest) {
  const access = await open(req.nextUrl.searchParams.get('projectId'))
  if (access.error) return access.error
  const { data, error } = await access.db.from('projects').select('memory_summary').eq('id', access.projectId).single()
  // The column comes from a migration that may not have been run: then the screen stays hidden.
  if (error) return NextResponse.json({ available: false })
  return NextResponse.json({ available: true, memory: String(data?.memory_summary ?? '') })
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const access = await open(body?.projectId)
  if (access.error) return access.error
  if (typeof body.memory !== 'string') return NextResponse.json({ error: 'Nothing to save' }, { status: 400 })
  if (body.memory.length > MAX_MEMORY) return NextResponse.json({ error: `Keep it under ${MAX_MEMORY} characters.` }, { status: 400 })
  const memory = withoutSecrets(body.memory.trim())
  const { error } = await access.db.from('projects').update({ memory_summary: memory || null }).eq('id', access.projectId)
  if (error) return NextResponse.json({ error: 'Could not save it. Try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, memory })
}
