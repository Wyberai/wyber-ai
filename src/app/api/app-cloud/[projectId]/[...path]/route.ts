import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { appCloudReady, usesAppCloud } from '@/lib/app-cloud/config'
import { handle, type Reply } from '@/lib/app-cloud/handler'
import { appCloudClient, supabaseStore } from '@/lib/app-cloud/store'
import { rateLimit } from '@/lib/rate-limit'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { sendEmail } from '@/lib/email/transport'

// Open to anyone on purpose: it is called by the sign-in screen inside a customer's app, which has no WyberAi session. Every request is
// checked by lib/app-cloud/handler: who may sign in, and whose records a token reaches. Tokens travel in a header, never a cookie.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, Prefer',
}
const MAX_BODY = 6_000_000

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

function send(reply: Reply) {
  if (reply.status === 204) return new NextResponse(null, { status: 204, headers: CORS })
  return NextResponse.json(reply.json ?? null, { status: reply.status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
}

async function serve(req: NextRequest, { params }: { params: Promise<{ projectId: string; path: string[] }> }) {
  const { projectId, path } = await params
  const missing = send({ status: 404, json: { msg: 'Not found' } })
  if (!appCloudReady() || !/^[0-9a-f-]{36}$/i.test(projectId)) return missing
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  if (!rateLimit(`app-cloud:${ip}`, 300, 60_000).allowed) return send({ status: 429, json: { msg: 'Too many requests.' } })
  try {
    const admin = await createAdminClient()
    const { data: project } = await admin.from('projects').select('name, user_id, files').eq('id', projectId).maybeSingle()
    // Only an app that was given the built-in database has one.
    if (!project || !usesAppCloud(project.files ?? {}, projectId)) return missing
    const { data: owner } = await admin.auth.admin.getUserById(project.user_id)
    if (!owner?.user?.email) return missing

    let body: unknown = null
    if (req.method === 'POST') {
      const raw = await req.text()
      if (raw.length > MAX_BODY) return send({ status: 413, json: { msg: 'Too large.' } })
      try { body = JSON.parse(raw || 'null') } catch { return send({ status: 400, json: { msg: 'Bad request.' } }) }
    }
    return send(await handle(
      {
        store: supabaseStore(appCloudClient()),
        secret: process.env.APP_CLOUD_SECRET!,
        project: { id: projectId, name: project.name || 'your app', ownerEmail: owner.user.email },
        now: Date.now(),
        allow: async (key, max, seconds) => (await rateLimitDb(`app-cloud:${key}`, max, seconds * 1000)).allowed,
        send: async (to, subject, html) => { await sendEmail({ from: 'WyberAi <hello@wyberai.com>', to, subject, html }) },
      },
      { method: req.method, path: path.join('/'), query: req.nextUrl.searchParams, token: req.headers.get('authorization')?.replace(/^Bearer /i, '') ?? null, body },
    ))
  } catch (e) {
    console.error('[app-cloud]', e)
    return send({ status: 500, json: { msg: 'Something went wrong. Try again.' } })
  }
}

export const GET = serve
export const POST = serve
export const DELETE = serve
