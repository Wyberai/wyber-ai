import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { learnFromProjects } from '@/lib/memory/learn'

// Notes about how someone builds, from projects they pick. Only their own projects: access to a shared or workspace
// project is not a right to learn from it. Nothing is saved here.

const MAX_CHOSEN = 10

async function me() {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  return user
}

export async function GET() {
  const user = await me()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await createServiceClient().from('projects').select('id, name').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(50)
  if (error) return NextResponse.json({ error: 'Could not read your projects.' }, { status: 500 })
  return NextResponse.json({ projects: data ?? [] })
}

export async function POST(req: NextRequest) {
  const user = await me()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const ids: string[] = Array.isArray(body?.projectIds) ? body.projectIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, MAX_CHOSEN) : []
  if (!ids.length) return NextResponse.json({ error: 'Choose at least one project.' }, { status: 400 })
  // Limited to the caller's own rows, whatever ids were sent.
  const { data, error } = await createServiceClient().from('projects').select('name, files').eq('user_id', user.id).in('id', ids)
  if (error) return NextResponse.json({ error: 'Could not read those projects.' }, { status: 500 })
  return NextResponse.json({ notes: learnFromProjects((data ?? []).map((p: { name: string | null; files: Record<string, string> | null }) => ({ name: p.name ?? 'Untitled', files: p.files ?? {} }))), studied: data?.length ?? 0 })
}
