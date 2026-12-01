import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { hasPreviousVersion, restorePreviousVersion } from '@/lib/publish-history'

// The version that was live before the latest publish: is there one, and put it back. Only for people who may change the
// project, and only while it is published.

async function open(projectId: string | null) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const admin = createServiceClient()
  if (!projectId || !(await canEditProject(admin, user.id, projectId))) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) }
  const { data: project } = await admin.from('projects').select('is_public').eq('id', projectId).maybeSingle()
  return { admin, published: !!project?.is_public }
}

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('projectId')
  const access = await open(projectId)
  if (access.error) return access.error
  const available = access.published && await hasPreviousVersion(access.admin.storage.from('published-apps'), projectId!)
  return NextResponse.json({ available })
}

export async function POST(req: NextRequest) {
  const { projectId } = await req.json().catch(() => ({ projectId: null }))
  const access = await open(typeof projectId === 'string' ? projectId : null)
  if (access.error) return access.error
  if (!access.published) return NextResponse.json({ error: 'This project is not published' }, { status: 400 })
  try {
    if (!(await restorePreviousVersion(access.admin.storage.from('published-apps'), projectId))) {
      return NextResponse.json({ error: 'There is no earlier published version to go back to' }, { status: 404 })
    }
  } catch (err) {
    console.error('[publish/previous] restore failed', projectId, err)
    return NextResponse.json({ error: 'Could not restore the previous version' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
