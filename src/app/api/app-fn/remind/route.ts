import { rateLimitDb } from '@/lib/rate-limit-db'
import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { REMIND_AFTER_MS, remindPage, verifyRemind } from '@/lib/app-functions/remind'

// The page behind the "Remind me once in 30 days" link in a buyer's receipt. Opening the link only shows a button (mail scanners open links, so opening
// must change nothing); pressing it schedules one email to that address. The link is signed for one order and one address. Off with the payments gateway.
export const maxDuration = 30

const HEAD = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" }
const page = (html: string, status = 200) => new Response(html, { status, headers: HEAD })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ACTION = '/api/app-fn/remind'

const blank = { o: '', e: '', t: '' }
const bad = () => page(remindPage('invalid', '', ACTION, blank), 400)

async function shopName(admin: Awaited<ReturnType<typeof createAdminClient>>, orderId: string): Promise<{ shop: string; projectId: string; paid: boolean } | null> {
  const { data: order } = await admin.from('app_orders').select('project_id, status').eq('id', orderId).maybeSingle()
  if (!order) return null
  const { data: project } = await admin.from('projects').select('name').eq('id', order.project_id).maybeSingle()
  return { shop: project?.name ?? '', projectId: order.project_id, paid: order.status === 'paid' }
}

const ok = (o: string, e: string, t: string) => UUID.test(o) && e.length > 3 && e.length <= 254 && e.includes('@') && !/[\s<>"]/.test(e) && verifyRemind(o, e, t, process.env.SECRETS_ENCRYPTION_KEY)

export async function GET(req: NextRequest) {
  if (!appFunctionsEnabled()) return page(remindPage('invalid', '', ACTION, blank), 404)
  const q = req.nextUrl.searchParams
  const o = q.get('o') ?? ''; const e = (q.get('e') ?? '').toLowerCase(); const t = q.get('t') ?? ''
  if (!ok(o, e, t)) return bad()
  const info = await shopName(await createAdminClient(), o)
  if (!info?.paid) return bad()
  return page(remindPage(q.get('a') === 'cancel' ? 'cancel-ask' : 'ask', info.shop, ACTION, { o, e, t }))
}

export async function POST(req: NextRequest) {
  if (!appFunctionsEnabled()) return page(remindPage('invalid', '', ACTION, blank), 404)
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitDb(`app-remind:${ip}`, 20, 600_000)).allowed) return page(remindPage('invalid', '', ACTION, blank), 429)
  const form = await req.formData().catch(() => null)
  const g = (k: string) => String(form?.get(k) ?? '')
  const o = g('o'); const e = g('e').toLowerCase(); const t = g('t'); const a = g('a')
  if (!ok(o, e, t)) return bad()
  const admin = await createAdminClient()
  const info = await shopName(admin, o)
  if (!info?.paid) return bad()
  if (a === 'cancel') {
    // Only a reminder that has not gone out yet can be cancelled.
    await admin.from('app_reminders').delete().eq('order_id', o).is('sent_at', null)
    return page(remindPage('cancelled', info.shop, ACTION, { o, e, t }))
  }
  // One per order: asking twice changes nothing, and a reminder that was already sent is not scheduled again.
  const { error } = await admin.from('app_reminders').upsert({ order_id: o, project_id: info.projectId, email: e, remind_at: new Date(Date.now() + REMIND_AFTER_MS).toISOString() }, { onConflict: 'order_id', ignoreDuplicates: true })
  if (error) return page(remindPage('invalid', info.shop, ACTION, blank), 500)
  return page(remindPage('done', info.shop, ACTION, { o, e, t }))
}
