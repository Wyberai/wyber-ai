import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { encrypt, decrypt } from '@/lib/secrets-crypto'
import { rateLimit } from '@/lib/rate-limit'
import { checkServerUrl } from '@/lib/mcp-client/guarded-fetch'
import { providerOfUrl } from '@/lib/video-tools/providers'
import { isFinancialUrl } from '@/lib/financials/providers'
import { listReadOnlyTools, runReadOnlyTool } from '@/lib/mcp-client/client'

// The signed-in user's own MCP connections. The tables are closed to the browser, so every query here is limited to the
// caller's id. Saved tokens are never sent back.

export const maxDuration = 60
const MAX_CONNECTIONS = 5

async function caller() {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  return user
}

export async function GET() {
  const user = await caller()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await createServiceClient().from('user_mcp_connections').select('id, name, url').eq('user_id', user.id).order('created_at')
  if (error) return NextResponse.json({ available: false })
  // A key saved for a video service lives in the same table but is not an MCP server: the video panel lists it.
  return NextResponse.json({ available: true, connections: (data ?? []).filter(c => !providerOfUrl(c.url) && !isFinancialUrl(c.url)) })
}

export async function POST(req: NextRequest) {
  const user = await caller()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!rateLimit(`mcp:${user.id}`, 30, 600_000).allowed) return NextResponse.json({ error: 'Too many requests. Wait a few minutes.' }, { status: 429 })

  const body = await req.json().catch(() => null)
  const db = createServiceClient()
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
  // A failure talking to the user's server is reported without internal details.
  const reason = (err: unknown) => (err instanceof Error ? err.message.slice(0, 200) : 'unknown error')

  if (body?.action === 'add') {
    const name = String(body.name ?? '').trim().slice(0, 60)
    const url = checkServerUrl(String(body.url ?? ''))
    const token = String(body.token ?? '').trim()
    if (!name) return fail('Give the connection a name.')
    if (typeof url === 'string') return fail(url)
    if (token.length > 4000) return fail('That token is too long.')
    const { data: existing } = await db.from('user_mcp_connections').select('id').eq('user_id', user.id)
    if ((existing?.length ?? 0) >= MAX_CONNECTIONS) return fail(`You can keep up to ${MAX_CONNECTIONS} connections. Remove one first.`)
    // Saved only once it answers.
    try { await listReadOnlyTools({ url: url.toString(), token }) } catch (err) { return fail(`Could not connect: ${reason(err)}`, 502) }
    let tokenEncrypted: string | null = null
    try { tokenEncrypted = token ? encrypt(token) : null } catch { return fail('Tokens cannot be stored safely right now.', 500) }
    const { data, error } = await db.from('user_mcp_connections').insert({ user_id: user.id, name, url: url.toString(), token_encrypted: tokenEncrypted }).select('id, name, url').single()
    if (error) return fail('Could not save the connection.', 500)
    return NextResponse.json({ connection: data })
  }

  const { data: row } = await db.from('user_mcp_connections').select('name, url, token_encrypted').eq('id', String(body?.id ?? '')).eq('user_id', user.id).maybeSingle()
  if (!row) return fail('Connection not found', 404)

  if (body.action === 'remove') {
    const { error } = await db.from('user_mcp_connections').delete().eq('id', body.id).eq('user_id', user.id)
    return error ? fail('Could not remove it.', 500) : NextResponse.json({ ok: true })
  }

  try {
    const target = { url: row.url, token: row.token_encrypted ? decrypt(row.token_encrypted) : undefined }
    if (body.action === 'tools') return NextResponse.json(await listReadOnlyTools(target))
    if (body.action === 'run') {
      const args = Object.fromEntries(Object.entries(body.args ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length <= 2000).slice(0, 20))
      return NextResponse.json(await runReadOnlyTool(target, String(body.tool ?? ''), args))
    }
  } catch (err) {
    return fail(reason(err), 502)
  }
  return fail('Unknown action')
}
