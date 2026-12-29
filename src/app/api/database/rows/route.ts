import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getAnonConnector, getMgmtToken } from '@/lib/rls-scan-project'
import { runSql } from '@/lib/supabase-management'
import { platformRef } from '@/lib/platform-ref'
import { rateLimit } from '@/lib/rate-limit'
import { filesSql, listSql, readOnlyQuery, rowsSql, slowSql, trimRows } from '@/lib/data-browser'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

// The owner reading their own database, never changing it. Off unless NEXT_PUBLIC_DATA_BROWSER=on. The connection is looked up
// by the caller's own id, so nobody can read through a connection someone else made.
async function connection(projectId: string) {
  if (process.env.NEXT_PUBLIC_DATA_BROWSER !== 'on') return fail('Not found', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Unauthorized', 401)
  if (!rateLimit(`rows:${user.id}`, 60, 600_000).allowed) return fail('Too many requests. Wait a few minutes.', 429)
  const admin = createServiceClient()
  const conn = await getAnonConnector(admin, projectId, user.id)
  const token = conn?.ref && conn.ref !== platformRef() ? await getMgmtToken(admin, projectId, user.id) : null
  if (!conn?.ref || !token) return fail('Connect your database with Supabase sign-in to see its rows.', 409)
  return { token, ref: conn.ref }
}

export async function GET(req: NextRequest) {
  const found = await connection(req.nextUrl.searchParams.get('projectId') ?? '')
  if (found instanceof NextResponse) return found
  const { token, ref } = found
  try {
    if (req.nextUrl.searchParams.get('files')) {
      const files = await runSql(token, ref, filesSql)
      return NextResponse.json({ files: trimRows(Array.isArray(files) ? files.slice(0, 100) : [], 100).rows })
    }
    if (req.nextUrl.searchParams.get('slow')) return NextResponse.json({ slow: trimRows(await runSql(token, ref, slowSql), 15).rows })
    const listed = (await runSql(token, ref, listSql)) as { table_name: string }[]
    const tables = Array.isArray(listed) ? listed.map(r => r.table_name) : []
    const table = req.nextUrl.searchParams.get('table')
    if (!table) return NextResponse.json({ tables })
    // Only a name the database itself just gave is ever put into a query.
    if (!tables.includes(table)) return fail('No such table.', 404)
    const page = Math.max(0, Math.floor(Number(req.nextUrl.searchParams.get('page'))) || 0)
    return NextResponse.json({ tables, ...trimRows(await runSql(token, ref, rowsSql(table, page))) })
  } catch {
    return fail('The database could not be read. Try again in a minute.', 502)
  }
}

/** The owner's own query. In the body, not the address, so it is not kept in request logs. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const found = await connection(String(body.projectId ?? ''))
  if (found instanceof NextResponse) return found
  const made = readOnlyQuery(String(body.query ?? ''))
  if ('error' in made) return fail(made.error, 400)
  try {
    const out = await runSql(found.token, found.ref, made.sql)
    return NextResponse.json(trimRows(Array.isArray(out) ? out : [], 100))
  } catch (e) {
    // The database's own words about the person's own query are what helps them fix it.
    return fail(e instanceof Error ? e.message.slice(0, 300) : 'The query could not be run.', 400)
  }
}
