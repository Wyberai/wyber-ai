import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email/transport'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { reminderEmail } from '@/lib/app-functions/remind'

// Every day (vercel.json). Sends the one reorder reminder a buyer asked for by pressing the button behind the link in their receipt. Each reminder is
// claimed (marked sent) before it is mailed, so a repeated run can never send the same one twice. Off with the payments gateway. ?dry=1 only counts.
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!appFunctionsEnabled()) return NextResponse.json({ ok: true, skipped: 'payments are not switched on' })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  const admin = await createAdminClient()

  const { data: due } = await admin.from('app_reminders').select('id, order_id, project_id, email').is('sent_at', null).lte('remind_at', new Date().toISOString()).limit(200)
  const rows = (due ?? []) as { id: string; order_id: string; project_id: string; email: string }[]
  if (dry || !rows.length) return NextResponse.json({ ok: true, dry, due: rows.length, sent: 0 })

  let sent = 0
  for (const r of rows) {
    const { data: claimed } = await admin.from('app_reminders').update({ sent_at: new Date().toISOString() }).eq('id', r.id).is('sent_at', null).select('id')
    if (!Array.isArray(claimed) || !claimed.length) continue
    const [{ data: order }, { data: project }] = await Promise.all([
      admin.from('app_orders').select('item_name').eq('id', r.order_id).maybeSingle(),
      admin.from('projects').select('name, published_url').eq('id', r.project_id).maybeSingle(),
    ])
    const mail = reminderEmail(project?.name ?? '', order?.item_name ?? 'your order', project?.published_url ?? null)
    try { await sendEmail({ from: 'WyberAi <hello@wyberai.com>', to: r.email, subject: mail.subject, html: mail.html, text: mail.text }); sent++ } catch (e) { console.error('[app-buyer-reminders] send failed:', String(e).slice(0, 160)) }
  }
  return NextResponse.json({ ok: true, dry, due: rows.length, sent })
}
