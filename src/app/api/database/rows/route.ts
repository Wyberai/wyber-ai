import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getAnonConnector, getMgmtToken } from '@/lib/rls-scan-project'
import { projectLogs, runSql } from '@/lib/supabase-management'
import { platformRef } from '@/lib/platform-ref'
import { rateLimit } from '@/lib/rate-limit'
import { columnsSql, LOG_SOURCES, logsSql, filesSql, listSql, readOnlyQuery, rowsSql, slowSql, trimRows, trialSql, updateSql } from '@/lib/data-browser'
import { recordAudit } from '@/lib/audit'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

// The owner reading their own database; changing one value is a separate switch (NEXT_PUBLIC_DATA_EDIT). Off unless NEXT_PUBLIC_DATA_BROWSER=on. The connection is looked up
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
  return { token, ref: conn.ref, userId: user.id }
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
    const logs = req.nextUrl.searchParams.get('logs')
    if (logs) {
      // Off unless NEXT_PUBLIC_DATA_LOGS=on: not yet tried against a real project.
      if (process.env.NEXT_PUBLIC_DATA_LOGS !== 'on') return fail('Not found', 404)
      if (!Object.hasOwn(LOG_SOURCES, logs)) return fail('No such log.', 404)
      return NextResponse.json({ logs: trimRows(await projectLogs(token, ref, logsSql(logs as keyof typeof LOG_SOURCES)), 50).rows })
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
  // Run for real, then thrown away. Off unless NEXT_PUBLIC_DATA_TRY=on.
  if (body.trial) {
    if (process.env.NEXT_PUBLIC_DATA_TRY !== 'on') return fail('Not found', 404)
    const trial = trialSql(String(body.query ?? ''))
    if ('error' in trial) return fail(trial.error, 400)
    try {
      await runSql(found.token, found.ref, trial.sql)
      return NextResponse.json({ works: true })
    } catch (e) {
      return fail(e instanceof Error ? e.message.slice(0, 300) : 'The change could not be tried.', 400)
    }
  }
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

/** One value of one row, changed by the owner. */
export async function PATCH(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_DATA_EDIT !== 'on') return fail('Not found', 404)
  const body = await req.json().catch(() => ({}))
  const projectId = String(body.projectId ?? '')
  const found = await connection(projectId)
  if (found instanceof NextResponse) return found
  const table = String(body.table ?? '')
  const column = String(body.column ?? '')
  const value = body.value === null ? null : String(body.value ?? '')
  try {
    const listed = (await runSql(found.token, found.ref, listSql)) as { table_name: string }[]
    if (!listed.some(r => r.table_name === table)) return fail('No such table.', 404)
    const columns = (await runSql(found.token, found.ref, columnsSql(table))) as { name: string; key: boolean }[]
    const made = updateSql(table, columns, body.row ?? {}, column, value)
    if ('error' in made) return fail(made.error, 400)
    const changed = (await runSql(found.token, found.ref, made.sql)) as unknown[]
    if (!changed.length) return fail('That row was not found. It may have changed; load the table again.', 409)
    // What was changed, not the value: the log is not a second copy of the customer's data.
    await recordAudit(projectId, found.userId, 'data.edit', { table, column })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return fail(e instanceof Error ? e.message.slice(0, 300) : 'The change could not be saved.', 400)
  }
}
