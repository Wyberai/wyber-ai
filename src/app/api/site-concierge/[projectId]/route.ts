// Public: the site assistant of a published site. A visitor sends the conversation so far and gets the next reply; when the assistant has
// prepared a request, the visitor presses Send, which comes back here as { confirm: token }. Off unless the platform and the owner both turned it on.
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { formsStore, runJob, tellOwner } from '@/lib/app-connect/server'
import { announceEnquiry } from '@/lib/notifications/events'
import { loadConcierge } from '@/lib/agent-ready/concierge/load'
import { runTurn } from '@/lib/agent-ready/concierge/engine'
import { open } from '@/lib/agent-ready/concierge/token'
import { anthropicModel } from '@/lib/agent-ready/concierge/model'
import { conciergeAvailable, readSettings, recordUsage } from '@/lib/agent-ready/concierge/settings'
import { ownerIsPaid } from '@/lib/agent-ready/concierge/plan'
import { submitAction } from '@/lib/agent-ready/submit'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
const MAX_BODY = 8_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const TURNS_PER_VISITOR = { max: 20, windowMs: 10 * 60_000 }
/** What the owner sees on a request that came through the site's own assistant. */
export const VIA_SITE_ASSISTANT = "the site's own assistant, on the visitor's behalf"

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }) }

export async function POST(req: NextRequest, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params
  // Off means off, and looks like nothing is there.
  if (!conciergeAvailable() || !UUID.test(projectId)) return json({ error: 'Not available.' }, 404)
  const text = await req.text().catch(() => '')
  if (text.length > MAX_BODY) return json({ error: 'That message is too long.' }, 413)
  let body: { messages?: unknown; confirm?: unknown }
  try { body = JSON.parse(text) } catch { return json({ error: 'That did not work. Try again.' }, 400) }

  try {
    const db = await createAdminClient()
    const settings = await readSettings(db as never, projectId)
    if (!settings.enabled) return json({ error: 'Not available.' }, 404)
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const allow = async (key: string, max: number, windowMs: number) => (await rateLimitDb(key, max, windowMs)).allowed

    // Part of the paid plans (pilot). Looks exactly like "not there" for the free plan and for a lookup that failed.
    const owner = await formsStore(db).project(projectId)
    if (!owner || !(await ownerIsPaid(db, owner.user_id))) return json({ error: 'Not available.' }, 404)

    const loaded = await loadConcierge(db as never, projectId)
    if (!loaded) return json({ error: 'Not available.' }, 404)

    // The visitor pressed Send on a request the assistant prepared.
    if (body.confirm !== undefined) {
      const opened = open(body.confirm, process.env.SITE_CONCIERGE_SECRET!, projectId)
      if (!opened.ok) return json({ result: { status: 'invalid', message: opened.reason === 'expired' ? 'That took too long. Please ask again and press Send.' : 'That request could not be checked. Please ask again.' } }, 200)
      const formCtx = {
        store: formsStore(db), ip, allow, run: runJob,
        received: (ownerId: string, pid: string, name: string | null) => announceEnquiry(db, ownerId, pid, name),
        broken: async (ownerId: string, pid: string, id: Parameters<typeof tellOwner>[3], why: string) => { await tellOwner(db, ownerId, pid, id, why) },
      }
      const result = await submitAction(formCtx, { projectId, action: loaded.manifest?.actions.find(a => a.id === opened.action), args: opened.fields, via: VIA_SITE_ASSISTANT })
      if (result.status === 'delivered' || result.status === 'partly_delivered') await recordUsage(db as never, projectId, { requestsSent: 1 })
      const friendly = result.status === 'delivered' || result.status === 'partly_delivered' ? 'Sent. The business will reply to the contact details you gave. This is a request, not a confirmed booking.' : result.message
      return json({ result: { status: result.status, message: friendly } })
    }

    // A turn of conversation.
    if (!(await allow(`concierge:ip:${projectId}:${ip}`, TURNS_PER_VISITOR.max, TURNS_PER_VISITOR.windowMs))) return json({ reply: 'You are sending messages very quickly. Please wait a few minutes.' }, 429)
    if (!(await allow(`concierge:day:${projectId}`, settings.dailyTurns, 24 * 60 * 60_000))) return json({ reply: 'The assistant has reached its limit for today. Please contact the business directly.' + (loaded.knowledge.contact.length ? '\n' + loaded.knowledge.contact.join('\n') : '') }, 429)
    const model = anthropicModel()
    if (!model) return json({ error: 'Not available.' }, 503)
    const out = await runTurn({ messages: body.messages, knowledge: loaded.knowledge, manifest: loaded.manifest, facts: loaded.facts, model, secret: process.env.SITE_CONCIERGE_SECRET!, projectId })
    const { usage, ...visible } = out
    await recordUsage(db as never, projectId, { replies: 1, inputTokens: usage?.input, outputTokens: usage?.output, cacheReadTokens: usage?.cacheRead })
    return json(visible)
  } catch (e) {
    console.error('[site-concierge]', e)
    return json({ reply: 'Sorry, something went wrong. Please try again in a moment.' }, 500)
  }
}
