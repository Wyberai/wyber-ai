import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { canEditRole, projectRole } from '@/lib/project-access'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { parseCommand, LIMITS } from '@/lib/sandbox/policy'
import { runInBox } from '@/lib/sandbox/box'
import { createBox, getBox } from '@/lib/sandbox/vercel'

// The editor's terminal: one command at a time in an isolated Vercel Sandbox, output streamed back, and the files the command changed
// returned for the change review. OFF until SANDBOX_TERMINAL=on is set (each box costs real money while it runs). No project secrets
// are ever put in the box; the box can reach the package registries and nothing else. Limits are per person per day.
export const maxDuration = 300

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NO_STORE = { 'Cache-Control': 'no-store' }
const enabled = () => process.env.SANDBOX_TERMINAL === 'on'
const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: NO_STORE })

export async function GET() {
  return NextResponse.json({ ok: true, enabled: enabled() }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  if (!enabled()) return fail('The terminal is not switched on yet.', 404)
  const body = (await req.json().catch(() => ({}))) as { projectId?: string; action?: string; name?: string; command?: string; overrides?: Record<string, unknown> }
  const projectId = String(body.projectId ?? '')
  if (!UUID.test(projectId)) return fail('That project was not found.', 404)
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return fail('Sign in to continue.', 401)
  const db = createServiceClient()
  const { exists, role } = await projectRole(db, user.id, projectId)
  if (!exists) return fail('That project was not found.', 404)
  if (!canEditRole(role)) return fail('You can run commands on projects you can edit.', 403)
  const who = { userId: user.id, projectId }

  if (body.action === 'start') {
    if (!(await rateLimitDb(`sandbox-start:${user.id}`, 20, 86_400_000)).allowed) return fail('You have used today\'s terminal sessions. Try again tomorrow.', 429)
    try {
      const box = await createBox(who)
      return NextResponse.json({ ok: true, name: box.name, minutes: Math.round(LIMITS.sandboxMs / 60_000) }, { headers: NO_STORE })
    } catch (e) {
      console.error('[sandbox] start failed', String(e).slice(0, 300))
      return fail('The terminal could not start just now. Nothing was changed. Try again in a minute.', 502)
    }
  }

  const name = String(body.name ?? '')
  if (!name || name.length > 120) return fail('Start the terminal first.')
  const box = await getBox(name, who)
  if (body.action === 'stop') {
    if (box) await box.stop().catch(() => {})
    return NextResponse.json({ ok: true }, { headers: NO_STORE })
  }
  if (body.action !== 'run') return fail('Unknown action.')
  if (!box) return fail('This terminal session has ended. Start a new one.', 410)

  const parsed = parseCommand(String(body.command ?? ''))
  if (!parsed.ok) return fail(parsed.error)
  if (!(await rateLimitDb(`sandbox-run:${user.id}`, 200, 86_400_000)).allowed) return fail('You have used today\'s terminal commands. Try again tomorrow.', 429)

  // The project as saved, with the editor's unsaved edits on top.
  const { data: row } = await db.from('projects').select('files').eq('id', projectId).maybeSingle()
  const project: Record<string, string> = {}
  for (const [p, f] of Object.entries((row?.files ?? {}) as Record<string, { content?: string }>)) if (typeof f?.content === 'string') project[p] = f.content
  for (const [p, c] of Object.entries(body.overrides ?? {}).slice(0, 60)) if (typeof c === 'string' && c.length <= LIMITS.fileBytes) project[p] = c

  const enc = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: Record<string, unknown>) => { try { controller.enqueue(enc.encode(JSON.stringify(ev) + '\n')) } catch { /* the page went away */ } }
      try {
        const r = await runInBox(box, project, parsed.cmd, parsed.args, { signal: req.signal, onOutput: o => send({ type: 'output', ...o }) })
        send({ type: 'done', exitCode: r.exitCode, timedOut: r.timedOut, changed: r.changed, deleted: r.deleted, skipped: r.skipped })
      } catch (e) {
        console.error('[sandbox] run failed', String(e).slice(0, 300))
        send({ type: 'error', message: 'The command could not be run just now. Nothing in your project was changed.' })
      } finally { try { controller.close() } catch { /* already closed */ } }
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } })
}
