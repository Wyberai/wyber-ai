// The owner's switch, daily limit and instructions for AI inside their app.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { appAiOn, clampDaily, DEFAULT_DAILY } from '@/lib/app-ai'

type Params = { params: Promise<{ id: string }> }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

async function owned(id: string) {
  if (!appAiOn()) return fail('Not found', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  const admin = createServiceClient()
  const { data: project } = await admin.from('projects').select('id').eq('id', id).eq('user_id', user.id).maybeSingle()
  return project ? admin : fail('Not found', 404)
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params
  const admin = await owned(id)
  if (admin instanceof NextResponse) return admin
  const { data } = await admin.from('project_app_ai').select('enabled, daily_limit, instructions').eq('project_id', id).maybeSingle()
  return NextResponse.json({ enabled: !!data?.enabled, dailyLimit: data?.daily_limit ?? DEFAULT_DAILY, instructions: data?.instructions ?? '' })
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params
  const admin = await owned(id)
  if (admin instanceof NextResponse) return admin
  const body = await req.json().catch(() => ({}))
  const { error } = await admin.from('project_app_ai').upsert({ project_id: id, enabled: body.enabled === true, daily_limit: clampDaily(body.dailyLimit), instructions: String(body.instructions ?? '').slice(0, 2000), updated_at: new Date().toISOString() }, { onConflict: 'project_id' })
  return error ? fail('Could not save.', 500) : NextResponse.json({ ok: true })
}
