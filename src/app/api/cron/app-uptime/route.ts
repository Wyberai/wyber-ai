import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { APP_BACK_FINGERPRINT, APP_DOWN_FINGERPRINT, addressesFor, checkApp, downMessageFor, isUp } from '@/lib/ops/app-uptime'
import { notifyPush } from '@/lib/push'

// Every 30 minutes (vercel.json). Visits each published web app's address, and its own domain when one is connected and verified.
// If an address does not answer (two tries), the owner gets the same "problem in your app" alert a visitor's script error raises:
// a bell item, a push and one email per project per day, and it shows in the editor's Problems list. When the app answers again, the
// alert is marked recovered and a "back" notice goes to the bell (no email). OFF until APP_UPTIME=on is set: turn it on after a ?dry=1
// run looks right. ?dry=1 always runs, reports what it would do and sends or writes nothing.
export const maxDuration = 300

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_PROJECTS = 150
const BATCH = 10

type Row = { id: string; name: string | null; user_id: string; subdomain: string; project_type: string | null; custom_domain: string | null; custom_domain_verified: boolean | null }
type OpenDown = { id: string; user_id: string; created_at: string; payload: Record<string, unknown> }

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  if (!dry && process.env.APP_UPTIME !== 'on') return NextResponse.json({ skipped: true, reason: 'APP_UPTIME is not on' })
  const admin = await createAdminClient()

  const { data: projects } = await admin.from('projects')
    .select('id, name, user_id, subdomain, project_type, custom_domain, custom_domain_verified')
    .eq('is_public', true).not('subdomain', 'is', null).neq('project_type', 'mobile')
    .order('updated_at', { ascending: false }).limit(MAX_PROJECTS)
  const list = (projects ?? []) as Row[]

  // Downtime alerts that have not been marked recovered yet, newest first.
  const { data: downs } = await admin.from('notifications').select('id, user_id, created_at, payload')
    .eq('type', 'app_error').filter('payload->>fingerprint', 'eq', APP_DOWN_FINGERPRINT)
    .gte('created_at', new Date(Date.now() - 4 * DAY_MS).toISOString()).order('created_at', { ascending: false }).limit(500)
  const open = new Map<string, OpenDown[]>()
  for (const d of (downs ?? []) as OpenDown[]) {
    if (d.payload?.resolvedAt) continue
    const pid = String(d.payload?.projectId ?? '')
    if (pid) open.set(pid, [...(open.get(pid) ?? []), d])
  }

  const report = { down: [] as { id: string; address: string; status: number | null; alerted: boolean }[], recovered: [] as string[] }
  for (let i = 0; i < list.length; i += BATCH) {
    const results = await Promise.all(list.slice(i, i + BATCH).map(async p => {
      for (const address of addressesFor(p)) {
        const status = await checkApp(address)
        if (!isUp(status)) return { p, failed: { address, status } }
      }
      return { p, failed: null }
    }))
    for (const { p, failed } of results) {
      const now = new Date().toISOString()
      const liveUrl = `https://wyberai.com/app/${p.subdomain}`
      const openForProject = open.get(p.id) ?? []

      if (!failed) {
        if (!openForProject.length) continue
        report.recovered.push(p.id)
        if (dry) continue
        for (const d of openForProject) await admin.from('notifications').update({ payload: { ...d.payload, resolvedAt: now } }).eq('id', d.id)
        const payload = { projectId: p.id, projectName: p.name, message: 'It was not answering and now it is.', stack: '', source: 'uptime check', path: '/', fingerprint: APP_BACK_FINGERPRINT, count: 1, firstSeen: now, lastSeen: now, liveUrl }
        await admin.from('notifications').insert({ user_id: p.user_id, type: 'app_error', payload, read: true })
        continue
      }

      let alerted = false
      const recentOpen = openForProject.some(d => Date.now() - new Date(d.created_at).getTime() < DAY_MS)
      if (!dry && !recentOpen) {
        const message = downMessageFor(failed.address, failed.status)
        const payload = { projectId: p.id, projectName: p.name, message, stack: '', source: 'uptime check', path: '/', fingerprint: APP_DOWN_FINGERPRINT, count: 1, firstSeen: now, lastSeen: now, liveUrl }
        const { data: inserted } = await admin.from('notifications').insert({ user_id: p.user_id, type: 'app_error', payload }).select('id').single()
        if (inserted) {
          alerted = true
          try { await notifyPush(admin, p.user_id, 'app_error', payload) } catch { /* push is best-effort */ }
          try {
            const { data: owner } = await admin.from('profiles').select('email, email_opt_out').eq('id', p.user_id).single()
            if (owner?.email && !owner.email_opt_out) {
              const { sendLiveAppErrorEmail } = await import('@/lib/email')
              const { unsubscribeUrl } = await import('@/lib/email/unsubscribe')
              await sendLiveAppErrorEmail(owner.email, p.name ?? 'Your app', p.id, liveUrl, message, unsubscribeUrl(owner.email))
            }
          } catch { /* email is best-effort */ }
        }
      }
      report.down.push({ id: p.id, address: failed.address, status: failed.status, alerted })
    }
  }
  return NextResponse.json({ ok: true, dry, checked: list.length, down: report.down.length, alerted: report.down.filter(d => d.alerted).length, recovered: report.recovered.length, detail: dry ? report : undefined })
}
