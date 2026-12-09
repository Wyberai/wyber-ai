import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { actionById } from '@/lib/dev-actions/registry'
import { executeAction } from '@/lib/dev-actions/execute'

// Developer mode "Actions": one-click checks and drafts. The project is read from the database for the signed-in
// owner, never taken from the request, and the address that is looked at is the one WyberAi published for that project.
// Credits are charged only after the action has produced a result, so a failed run costs nothing (see execute.ts).
export const maxDuration = 120

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { projectId, actionId } = await req.json().catch(() => ({})) as { projectId?: string; actionId?: string }
    if (!projectId || typeof projectId !== 'string' || !actionId || typeof actionId !== 'string') return NextResponse.json({ error: 'Missing projectId or actionId' }, { status: 400 })
    const def = actionById(actionId)
    if (!def || def.opens) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

    const { allowed } = rateLimit(`dev-action:${user.id}`, 30, 60 * 60 * 1000)
    if (!allowed) return NextResponse.json({ error: 'That is a lot of checks in an hour. Try again in a little while.' }, { status: 429 })

    const out = await executeAction(await createAdminClient(), user.id, projectId, actionId)
    if (!out.ok) return NextResponse.json(out.body, { status: out.status })
    return NextResponse.json({ ...out.result, cost: out.cost, creditsRemaining: out.creditsRemaining })
  } catch (err) {
    console.error('[dev-actions/run]', err)
    return NextResponse.json({ error: 'Something went wrong running this check.' }, { status: 500 })
  }
}
