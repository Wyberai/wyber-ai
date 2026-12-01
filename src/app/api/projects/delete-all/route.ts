import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { tearDownCloudDatabases } from '@/lib/cloud-teardown'

// "Delete all projects" in Settings. It covers only the caller's own personal projects: projects shared with them are not
// theirs, and projects that belong to a team are left alone because other people work in them.

async function ownProjects() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const admin = await createAdminClient()
  const { data, error } = await admin.from('projects').select('id, org_id').eq('user_id', user.id).limit(1000)
  if (error) return { response: NextResponse.json({ error: 'Could not read your projects. Nothing was deleted.' }, { status: 500 }) }
  const rows = (data ?? []) as { id: string; org_id: string | null }[]
  return { user, admin, personal: rows.filter(p => !p.org_id).map(p => p.id), team: rows.filter(p => p.org_id).length }
}

export async function GET() {
  const found = await ownProjects()
  if (found.response) return found.response
  return NextResponse.json({ count: found.personal.length, teamCount: found.team })
}

export async function POST(req: NextRequest) {
  const found = await ownProjects()
  if (found.response) return found.response
  const { user, admin, personal } = found
  const body = await req.json().catch(() => null)
  if (body?.confirm !== 'DELETE') return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 })
  if (!personal.length) return NextResponse.json({ deleted: 0, kept: 0 })

  let failed: Set<string>
  try {
    // Only the projects being deleted: a database on a team project stays.
    failed = await tearDownCloudDatabases(admin, { ownedProjectIds: personal })
  } catch (err) {
    console.error('[projects/delete-all]', err)
    return NextResponse.json({ error: 'Could not check your cloud databases. Nothing was deleted.' }, { status: 500 })
  }

  const removable = personal.filter(id => !failed.has(id))
  let deleted = 0
  for (let i = 0; i < removable.length; i += 100) {
    const chunk = removable.slice(i, i + 100)
    const { error } = await admin.from('projects').delete().eq('user_id', user.id).in('id', chunk)
    if (error) {
      console.error('[projects/delete-all] delete failed', error)
      return NextResponse.json({ error: `Stopped after deleting ${deleted} of ${personal.length} projects. Try again.`, deleted }, { status: 500 })
    }
    deleted += chunk.length
  }
  return NextResponse.json({ deleted, kept: personal.length - deleted })
}
