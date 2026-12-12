// Public: the tool endpoint of a published site (MCP over HTTP). An assistant lists the site's actions and sends one for a person.
// Everything it may do is what the site's own action list says (written at publish); delivery is the same path as a visitor's form.
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { formsStore, runJob, tellOwner } from '@/lib/app-connect/server'
import { announceEnquiry } from '@/lib/notifications/events'
import { readActionList } from '@/lib/agent-ready/store'
import { handleRpc } from '@/lib/agent-ready/rpc'
import { submitAction } from '@/lib/agent-ready/submit'
import type { ActionManifest } from '@/lib/agent-ready/manifest'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id',
}
const MAX_BODY = 12_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const rpcError = (status: number, code: number, message: string) => NextResponse.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers: CORS })

export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }) }

// No streaming: a plain GET is told so, as the protocol asks.
export async function GET() { return new NextResponse('This address takes POST requests (MCP over HTTP).', { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } }) }

export async function POST(req: NextRequest, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params
  if (!UUID.test(projectId)) return rpcError(404, -32001, 'No such site.')
  const text = await req.text().catch(() => '')
  if (text.length > MAX_BODY) return rpcError(413, -32600, 'Too large.')
  let body: unknown
  try { body = JSON.parse(text) } catch { return rpcError(400, -32700, 'That is not JSON.') }

  try {
    const db = await createAdminClient()
    const raw = await readActionList(db as never, projectId)
    if (!raw) return rpcError(404, -32001, 'This site has no action list.')
    let manifest: ActionManifest
    try { manifest = JSON.parse(raw) as ActionManifest } catch { return rpcError(500, -32603, 'The action list is damaged.') }

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const formCtx = {
      store: formsStore(db),
      ip,
      allow: async (key: string, max: number, windowMs: number) => (await rateLimitDb(key, max, windowMs)).allowed,
      run: runJob,
      received: (ownerId: string, pid: string, name: string | null) => announceEnquiry(db, ownerId, pid, name),
      broken: async (ownerId: string, pid: string, id: Parameters<typeof tellOwner>[3], why: string) => { await tellOwner(db, ownerId, pid, id, why) },
    }
    const reply = await handleRpc(body, {
      manifest,
      call: (name, args, opts) => submitAction(formCtx, { projectId, action: manifest.actions.find(a => a.id === name), args, dryRun: opts.dryRun }),
    })
    if (reply.body === null) return new NextResponse(null, { status: reply.status, headers: CORS })
    return NextResponse.json(reply.body, { status: reply.status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[site-agent]', e)
    return rpcError(500, -32603, 'Something went wrong.')
  }
}
