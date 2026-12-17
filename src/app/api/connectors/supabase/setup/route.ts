import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { trustedConnector } from '@/lib/trusted-connector'
import { readSetup } from '@/lib/setup-guide.server'

// What is left before real people can sign up to this app. Owner only: it describes the settings of their database.
export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const admin = await createAdminClient()
  const { data: project } = projectId ? await admin.from('projects').select('user_id, published_url').eq('id', projectId).maybeSingle() : { data: null }
  if (!project || project.user_id !== user.id) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const connector = await trustedConnector<{ config?: { ref?: string } }>(admin, projectId, 'supabase', 'config')
  const steps = connector ? await readSetup(user.id, projectId, project.published_url ?? null, connector.config?.ref) : null
  return NextResponse.json({ steps: steps ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}
