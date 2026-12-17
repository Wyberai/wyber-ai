import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyBuildFilesLink } from '@/lib/build-files-link'

// Called by the GitHub Actions build workflow to fetch the project's file
// snapshot without a user sign-in. The link is signed for one project and expires (lib/build-files-link.ts).
export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('projectId')

  if (!projectId || !verifyBuildFilesLink(req.nextUrl.searchParams)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const admin = await createAdminClient()
  const { data: project } = await admin
    .from('projects')
    .select('appetize_build_snapshot, appetize_build_status, name')
    .eq('id', projectId)
    .single()

  if (!project?.appetize_build_snapshot) {
    return NextResponse.json({ error: 'No build snapshot — trigger a build first' }, { status: 404 })
  }

  return NextResponse.json({
    projectId,
    projectName: project.name ?? 'WyberAi App',
    files: project.appetize_build_snapshot,
  })
}
