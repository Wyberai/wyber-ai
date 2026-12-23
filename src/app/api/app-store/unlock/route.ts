import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { findApp, projectFiles } from '@/lib/app-store/compose'
import { supabaseLedger } from '@/lib/app-store/ledger'
import { unlock } from '@/lib/app-store/purchase'

// POST /api/app-store/unlock  { slug, action: 'use' | 'build' }
export async function POST(req: NextRequest) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })

  const { slug, action } = await req.json().catch(() => ({}))
  const app = findApp(String(slug))
  if (!app || (action !== 'use' && action !== 'build')) return NextResponse.json({ error: 'Unknown app' }, { status: 404 })

  try {
    const admin = await createAdminClient()
    const result = await unlock(
      supabaseLedger(admin), user.id, app.slug, action,
      async () => {
        if (action === 'use') return null
        const { data, error } = await admin.from('projects').insert({
          name: app.name,
          framework: 'react-vite',
          user_id: user.id,
          project_type: app.kind === 'website' ? 'website' : app.kind === 'saas' ? 'saas' : 'app',
          files: projectFiles(app),
          initial_prompt: '',
        }).select('id').single()
        if (error || !data) throw new Error(error?.message || 'No project')
        return data.id as string
      },
      async (id) => !!(await admin.from('projects').select('id').eq('id', id).eq('user_id', user.id).maybeSingle()).data,
    )
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ projectId: result.projectId, charged: result.charged })
  } catch (err) {
    console.error('App store unlock:', err)
    return NextResponse.json({ error: 'The store is not available right now. You have not been charged.' }, { status: 503 })
  }
}
