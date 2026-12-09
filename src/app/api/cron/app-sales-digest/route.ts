import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email/transport'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { digestEmail, summarise, type DigestOrder } from '@/lib/app-functions/digest'

// Mondays (vercel.json). One email per shop owner with the last seven days of confirmed sales from the apps they have published. Sent to the owner's
// own account address only. Off with the payments gateway. ?dry=1 says what it would send and sends nothing.
export const maxDuration = 120

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com'

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!appFunctionsEnabled()) return NextResponse.json({ ok: true, skipped: 'payments are not switched on' })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  const admin = await createAdminClient()
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString()

  const { data: orders } = await admin.from('app_orders').select('project_id, item_name, quantity, amount, currency, status').in('status', ['paid', 'mismatch']).gte('created_at', since).limit(5000)
  const list = (orders ?? []) as DigestOrder[]
  const ids = [...new Set(list.map(o => o.project_id))]
  if (!ids.length) return NextResponse.json({ ok: true, owners: 0, sent: 0 })

  const { data: projects } = await admin.from('projects').select('id, name, user_id').in('id', ids)
  const names: Record<string, string> = {}
  const ownerOf: Record<string, string> = {}
  for (const p of (projects ?? []) as { id: string; name: string | null; user_id: string }[]) { names[p.id] = p.name ?? ''; ownerOf[p.id] = p.user_id }

  const shops = summarise(list, names)
  const byOwner = new Map<string, typeof shops>()
  for (const s of shops) { const o = ownerOf[s.projectId]; if (o) byOwner.set(o, [...(byOwner.get(o) ?? []), s]) }

  const { data: profiles } = await admin.from('profiles').select('id, email, email_opt_out').in('id', [...byOwner.keys()])
  const sent: string[] = []
  for (const p of (profiles ?? []) as { id: string; email: string | null; email_opt_out: boolean | null }[]) {
    if (!p.email || p.email_opt_out) continue
    const mail = digestEmail(byOwner.get(p.id) ?? [], APP_URL)
    sent.push(p.id)
    if (dry) continue
    try { await sendEmail({ from: 'WyberAi <hello@wyberai.com>', to: p.email, subject: mail.subject, html: mail.html, text: mail.text }) } catch (e) { console.error('[app-sales-digest] send failed:', String(e).slice(0, 160)) }
  }
  return NextResponse.json({ ok: true, dry, owners: byOwner.size, sent: sent.length })
}
