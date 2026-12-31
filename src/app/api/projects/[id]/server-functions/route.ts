// The owner installing their app's server code into their own Supabase project, and setting when it runs. 404 unless
// NEXT_PUBLIC_APP_FUNCTIONS=on and APP_FUNCTION_SECRET is set.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getAnonConnector, getMgmtToken } from '@/lib/rls-scan-project'
import { deployEdgeFunction, runSql, setProjectSecrets } from '@/lib/supabase-management'
import { platformRef } from '@/lib/platform-ref'
import { rateLimit } from '@/lib/rate-limit'
import { listSql } from '@/lib/data-browser'
import { appFunctions, callKey, EVERY, installable, newRowSql, scheduleSql, serverFunctionsOn, stopNewRowSql, unscheduleSql, type Every } from '@/lib/app-server-functions'

type Params = { params: Promise<{ id: string }> }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

async function owned(id: string) {
  if (!serverFunctionsOn()) return fail('Not found', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  if (!rateLimit(`serverfn:${user.id}`, 30, 600_000).allowed) return fail('Too many requests. Wait a few minutes.', 429)
  const admin = createServiceClient()
  const { data: project } = await admin.from('projects').select('files').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!project) return fail('Not found', 404)
  return { admin, userId: user.id, functions: appFunctions(project.files ?? {}) }
}

export async function GET(_req: NextRequest, { params }: Params) {
  const found = await owned((await params).id)
  if (found instanceof NextResponse) return found
  // The source is returned so the owner can read what they are about to install.
  return NextResponse.json({ functions: found.functions })
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params
  const found = await owned(id)
  if (found instanceof NextResponse) return found
  const body = await req.json().catch(() => ({}))
  const fn = found.functions.find(f => f.name === body.name)
  if (!fn) return fail('No such function in this app.', 404)

  const conn = await getAnonConnector(found.admin, id, found.userId)
  const token = conn?.ref && conn.ref !== platformRef() ? await getMgmtToken(found.admin, id, found.userId) : null
  if (!conn?.ref || !token) return fail('Connect your database with Supabase sign-in first.', 409)
  const target = { url: conn.url, anonKey: conn.anonKey, key: callKey(id) }

  try {
    switch (body.action) {
      case 'install': {
        const made = installable(fn.source)
        if ('error' in made) return fail(made.error, 400)
        await setProjectSecrets(token, conn.ref, [{ name: 'WYBER_CALL_KEY', value: target.key }])
        await deployEdgeFunction(token, conn.ref, { slug: fn.name, source: made.code, verifyJwt: true })
        break
      }
      case 'schedule':
        if (!(body.every in EVERY)) return fail('Choose hourly, daily or weekly.', 400)
        await runSql(token, conn.ref, scheduleSql(target, fn.name, body.every as Every))
        break
      case 'unschedule':
        await runSql(token, conn.ref, unscheduleSql(fn.name))
        break
      case 'on-new-row': {
        const tables = ((await runSql(token, conn.ref, listSql)) as { table_name: string }[]).map(r => r.table_name)
        if (!tables.includes(body.table)) return fail('No such table.', 404)
        await runSql(token, conn.ref, newRowSql(target, fn.name, body.table))
        break
      }
      case 'stop-new-row':
        await runSql(token, conn.ref, stopNewRowSql(fn.name))
        break
      default:
        return fail('Unknown action.', 400)
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message.slice(0, 300) : 'That could not be done.', 502)
  }
  return NextResponse.json({ ok: true })
}
