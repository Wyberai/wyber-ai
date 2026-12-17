import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email/transport'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { groupOpen, unfinishedEmail, windowFor, type OpenOrder } from '@/lib/app-functions/unfinished'

// Every day (vercel.json). One email per shop owner listing checkouts started 24 to 48 hours ago and not paid. Sent to the owner's own account address
// only, never to the visitor. Off with the payments gateway. ?dry=1 says what it would send and sends nothing.
export const maxDuration = 120

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com'

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!appFunctionsEnabled()) return NextResponse.json({ ok: true, skipped: 'payments are not switched on' })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  const admin = await createAdminClient()
  const w = windowFor(Date.now())

  const { data: orders } = await admin.from('app_orders').select('id, project_id, item_name, quantity, amount, currency, email, status, created_at').in('status', ['created', 'failed']).gte('created_at', w.from).lt('created_at', w.to).limit(5000)
  const list = (orders ?? []) as OpenOrder[]
  const ids = [...new Set(list.map(o => o.project_id))]
  if (!ids.length) return NextResponse.json({ ok: true, owners: 0, sent: 0 })

  const { data: projects } = await admin.from('projects').select('id, name, user_id').in('id', ids)
  const names: Record<string, string> = {}
  const ownerOf: Record<string, string> = {}
  for (const p of (projects ?? []) as { id: string; name: string | null; user_id: string }[]) { names[p.id] = p.name ?? ''; ownerOf[p.id] = p.user_id }

  const shops = groupOpen(list, names)
  const byOwner = new Map<string, typeof shops>()
  for (const s of shops) { const o = ownerOf[s.projectId]; if (o) byOwner.set(o, [...(byOwner.get(o) ?? []), s]) }

  const { data: profiles } = await admin.from('profiles').select('id, email, email_opt_out').in('id', [...byOwner.keys()])
  let sent = 0
  for (const p of (profiles ?? []) as { id: string; email: string | null; email_opt_out: boolean | null }[]) {
    if (!p.email || p.email_opt_out) continue
    const mail = unfinishedEmail(byOwner.get(p.id) ?? [], APP_URL)
    sent++
    if (dry) continue
    try { await sendEmail({ from: 'WyberAi <hello@wyberai.com>', to: p.email, subject: mail.subject, html: mail.html, text: mail.text }) } catch (e) { console.error('[app-unfinished-checkouts] send failed:', String(e).slice(0, 160)) }
  }
  return NextResponse.json({ ok: true, dry, owners: byOwner.size, sent })
}
