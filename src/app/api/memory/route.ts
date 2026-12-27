import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { cleanContent, fullMemoryOn, listItems } from '@/lib/memory/book'

// The person's memory: see all of it, correct it, add to it, erase it or switch it off.

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

async function open(projectId: unknown) {
  if (!fullMemoryOn()) return { error: bad('Not found', 404) }
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { error: bad('Unauthorized', 401) }
  const db = createServiceClient()
  const id = typeof projectId === 'string' && projectId ? projectId : null
  if (id && !(await canEditProject(db, user.id, id))) return { error: bad('Not found', 404) }
  return { db, userId: user.id, projectId: id }
}

type Access = { db: ReturnType<typeof createServiceClient>; userId: string; projectId: string | null }

async function answer({ db, userId, projectId }: Access) {
  try {
    const [items, settings] = await Promise.all([listItems(db, userId, projectId), db.from('memory_settings').select('enabled').eq('user_id', userId).maybeSingle()])
    return NextResponse.json({ available: true, enabled: settings.data?.enabled !== false, ...items })
  } catch {
    // The tables come from a migration that may not have been run: then the screen stays hidden.
    return NextResponse.json({ available: false })
  }
}

export async function GET(req: NextRequest) {
  const access = await open(req.nextUrl.searchParams.get('projectId'))
  if (access.error) return access.error
  return answer(access)
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const access = await open(body?.projectId)
  if (access.error) return access.error
  const { db, userId, projectId } = access
  const content = cleanContent(body?.content)
  const action = body?.action
  let failed: unknown = null

  if (action === 'enable') {
    failed = (await db.from('memory_settings').upsert({ user_id: userId, enabled: body.enabled === true, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })).error
  } else if (action === 'add') {
    if (!content) return bad('Write something to remember.')
    if (body.about === 'project' && !projectId) return bad('Open a project first.')
    failed = (await db.from('memory_items').insert([{ user_id: userId, project_id: body.about === 'project' ? projectId : null, kind: 'fact', content }])).error
  } else if (action === 'edit' || action === 'remove') {
    // Only an item of theirs about themself, or one belonging to the project they have open.
    const { data: item } = await db.from('memory_items').select('id, user_id, project_id').eq('id', String(body.id ?? '')).maybeSingle()
    if (!item || (item.project_id ? item.project_id !== projectId : item.user_id !== userId)) return bad('Not found', 404)
    if (action === 'edit' && !content) return bad('Write something to remember.')
    failed = action === 'remove'
      ? (await db.from('memory_items').delete().eq('id', item.id)).error
      : (await db.from('memory_items').update({ content, updated_at: new Date().toISOString() }).eq('id', item.id)).error
  } else if (action === 'clear' && body.about === 'person') {
    failed = (await db.from('memory_items').delete().eq('user_id', userId).is('project_id', null)).error
  } else if (action === 'clear' && body.about === 'project' && projectId) {
    failed = (await db.from('memory_items').delete().eq('project_id', projectId)).error
  } else {
    return bad('Nothing to do')
  }
  if (failed) return bad('Could not save it. Try again.', 500)
  return answer(access)
}
