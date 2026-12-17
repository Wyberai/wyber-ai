// A page that crashed in someone's browser says so here. Open to anyone, so it is limited hard, takes only short text,
// stores nothing and always answers the same way.

import { NextRequest, NextResponse } from 'next/server'
import { alertFounder } from '@/lib/ops/alert'
import { rateLimitDb } from '@/lib/rate-limit-db'

const done = () => new NextResponse(null, { status: 204 })

export async function POST(req: NextRequest) {
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 4_000) return done()
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    if (!(await rateLimitDb(`client-error:${ip}`, 5, 60 * 60 * 1000)).allowed) return done()
    const body = await req.json().catch(() => null) as { message?: unknown; path?: unknown; digest?: unknown } | null
    if (!body || typeof body.message !== 'string' || !body.message.trim()) return done()
    const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : undefined)
    await alertFounder({ source: 'browser', message: body.message.slice(0, 500), path: text(body.path), digest: text(body.digest) })
  } catch (e) {
    console.error('[client-error]', e)
  }
  return done()
}
