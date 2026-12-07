import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { appBrief, companionPrompt, KIND_WORDS, type CompanionKind, type SourceProject } from '@/lib/companion'

// Makes a second project that belongs with an existing one: its notes are the app brief, and it is connected to the same database. Creating it costs
// nothing; building it is an ordinary build. Only the owner of the first project: the brief carries its requests, notes and prices.
export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { sourceProjectId, kind } = await req.json().catch(() => ({})) as { sourceProjectId?: string; kind?: CompanionKind }
  if (!sourceProjectId || !kind || !(kind in KIND_WORDS)) return NextResponse.json({ error: 'Choose a project and what to build.' }, { status: 400 })
  if (!(await rateLimitDb(`companion:${user.id}`, 10, 3_600_000)).allowed) return NextResponse.json({ error: 'Too many new projects for now.' }, { status: 429 })

  const admin = await createAdminClient()
  const { data: source } = await admin.from('projects').select('id, user_id, name, project_type, initial_prompt, knowledge, files').eq('id', sourceProjectId).maybeSingle()
  if (!source || source.user_id !== user.id) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  // A newer column; a project still copies without it.
  const { data: memory } = await admin.from('projects').select('memory_summary').eq('id', sourceProjectId).maybeSingle()

  const brief = appBrief({ ...(source as SourceProject), memory_summary: (memory as { memory_summary?: string } | null)?.memory_summary ?? null })
  const name = String(source.name || 'My app')
  const { data: created, error } = await admin.from('projects')
    .insert({ name: `${name} (${KIND_WORDS[kind]})`.slice(0, 60), user_id: user.id, project_type: kind, framework: kind === 'mobile' ? 'react-native' : 'react-vite', knowledge: brief, initial_prompt: '' })
    .select('id').single()
  if (error || !created) return NextResponse.json({ error: 'Could not create the project.' }, { status: 500 })

  // The same database: the public connection only. The access that can change the database's structure stays with the first project.
  const { data: db } = await admin.from('project_connectors').select('api_key, config').eq('project_id', sourceProjectId).eq('user_id', user.id).eq('service', 'supabase').maybeSingle()
  let sharesDatabase = false
  if (db) {
    const { error: linkError } = await admin.from('project_connectors').insert({ project_id: created.id, user_id: user.id, service: 'supabase', api_key: db.api_key, config: db.config, connected_at: new Date().toISOString() })
    sharesDatabase = !linkError
  }
  return NextResponse.json({ projectId: created.id, prompt: companionPrompt(name, kind, sharesDatabase), sharesDatabase })
}
