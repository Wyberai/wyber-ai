import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { buildProjectFiles } from '@/lib/project-files/build'
import { loadProjectRecords } from '@/lib/project-files/records'

// The 23 project files, written fresh from the project as it is now. For people who may change the project.
export async function GET(req: NextRequest) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId')
  const db = createServiceClient()
  if (!projectId || !(await canEditProject(db, user.id, projectId))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: project } = await db.from('projects').select('*').eq('id', projectId).single()
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ files: buildProjectFiles(await loadProjectRecords(db, project)) })
}
