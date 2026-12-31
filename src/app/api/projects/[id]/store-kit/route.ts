// Adds the files that send a phone app to the stores from the owner's own accounts. 404 unless NEXT_PUBLIC_STORE_KIT=on.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { storeKitFiles } from '@/lib/store-kit'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NEXT_PUBLIC_STORE_KIT !== 'on') return fail('Not found', 404)
  const { id } = await params
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  const admin = createServiceClient()
  const { data: project } = await admin.from('projects').select('name, files').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!project) return fail('Not found', 404)
  const made = storeKitFiles(project.files ?? {}, project.name || 'My app', id)
  if (!made.ok) return fail(made.reason, 400)
  const files: Record<string, unknown> = { ...(project.files ?? {}) }
  for (const [path, content] of Object.entries(made.written)) files[path] = { path, content, language: path.endsWith('.json') ? 'json' : path.endsWith('.md') ? 'markdown' : 'yaml' }
  const { error } = await admin.from('projects').update({ files, updated_at: new Date().toISOString() }).eq('id', id)
  return error ? fail('Could not save.', 500) : NextResponse.json({ written: made.written })
}
