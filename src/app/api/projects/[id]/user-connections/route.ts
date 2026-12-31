// The owner installing "app users connect their own Google Calendar" into their own database. The Google secrets go straight
// to their Supabase project and are not kept here. 404 unless NEXT_PUBLIC_USER_CONNECTIONS=on.
import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getAnonConnector, getMgmtToken } from '@/lib/rls-scan-project'
import { deployEdgeFunction, runSql, setProjectSecrets } from '@/lib/supabase-management'
import { platformRef } from '@/lib/platform-ref'
import { rateLimit } from '@/lib/rate-limit'
import { queryProblem } from '@/lib/data-browser'
import { CONNECT_SLUG, CONNECT_SOURCE, CONNECT_SQL } from '@/lib/connect-kit'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NEXT_PUBLIC_USER_CONNECTIONS !== 'on') return fail('Not found', 404)
  const { id } = await params
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  if (!rateLimit(`user-connections:${user.id}`, 10, 600_000).allowed) return fail('Too many tries. Wait a few minutes.', 429)
  const admin = createServiceClient()
  const { data: project } = await admin.from('projects').select('published_url').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!project) return fail('Not found', 404)
  if (!project.published_url) return fail('Publish your app first: people are sent back to its address.', 400)
  const body = await req.json().catch(() => ({}))
  const clientId = String(body.clientId ?? '').trim()
  const clientSecret = String(body.clientSecret ?? '').trim()
  if (!clientId || !clientSecret) return fail('Add your Google client ID and secret.', 400)

  const conn = await getAnonConnector(admin, id, user.id)
  const token = conn?.ref && conn.ref !== platformRef() ? await getMgmtToken(admin, id, user.id) : null
  if (!conn?.ref || !token) return fail('Connect your database with Supabase sign-in first.', 409)
  try {
    await runSql(token, conn.ref, CONNECT_SQL)
    await setProjectSecrets(token, conn.ref, [
      { name: 'GOOGLE_CLIENT_ID', value: clientId }, { name: 'GOOGLE_CLIENT_SECRET', value: clientSecret },
      { name: 'CONNECT_SECRET', value: randomBytes(24).toString('hex') }, { name: 'APP_URL', value: project.published_url },
    ])
    // The function asks the database who is calling, on every request.
    await deployEdgeFunction(token, conn.ref, { slug: CONNECT_SLUG, source: CONNECT_SOURCE, verifyJwt: false })
  } catch (e) {
    return fail(queryProblem(e, 'That could not be done.'), 502)
  }
  return NextResponse.json({ ok: true, redirect: project.published_url })
}
