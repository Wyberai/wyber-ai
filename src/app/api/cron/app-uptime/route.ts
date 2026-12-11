import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { APP_DOWN_FINGERPRINT, checkApp, downMessage, isUp } from '@/lib/ops/app-uptime'
import { notifyPush } from '@/lib/push'

// Every 30 minutes (vercel.json). Visits each published web app's address. If it does not answer (two tries), the owner gets the same
// "problem in your app" alert a visitor's script error raises: a bell item, a push and one email per project per day. The alert is
// made once per project per 24 hours. OFF until APP_UPTIME=on is set (turn it on after a ?dry=1 run looks right). ?dry=1 always runs, reports what it would do and sends nothing.
export const maxDuration = 300

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_PROJECTS = 150
const BATCH = 10

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  if (!dry && process.env.APP_UPTIME !== 'on') return NextResponse.json({ skipped: true, reason: 'APP_UPTIME is not on' })
  const admin = await createAdminClient()

  const { data: projects } = await admin.from('projects')
    .select('id, name, user_id, subdomain, project_type')
    .eq('is_public', true).not('subdomain', 'is', null).neq('project_type', 'mobile')
    .order('updated_at', { ascending: false }).limit(MAX_PROJECTS)
  const list = (projects ?? []) as { id: string; name: string | null; user_id: string; subdomain: string; project_type: string | null }[]

  const down: { id: string; name: string; status: number | null; alerted: boolean }[] = []
  for (let i = 0; i < list.length; i += BATCH) {
    const chunk = list.slice(i, i + BATCH)
    const results = await Promise.all(chunk.map(async p => ({ p, status: await checkApp(`https://wyberai.com/app/${p.subdomain}`) })))
    for (const { p, status } of results) {
      if (isUp(status)) continue
      let alerted = false
      if (!dry) {
        const since = new Date(Date.now() - DAY_MS).toISOString()
        const { data: recent } = await admin.from('notifications').select('id').eq('user_id', p.user_id).eq('type', 'app_error')
          .gte('created_at', since).filter('payload->>projectId', 'eq', p.id).filter('payload->>fingerprint', 'eq', APP_DOWN_FINGERPRINT).limit(1)
        if (!recent?.length) {
          const now = new Date().toISOString()
          const liveUrl = `https://wyberai.com/app/${p.subdomain}`
          const message = downMessage(status)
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
      }
      down.push({ id: p.id, name: p.name ?? '', status, alerted })
    }
  }
  return NextResponse.json({ ok: true, dry, checked: list.length, down: down.length, alerted: down.filter(d => d.alerted).length, projects: dry ? down : undefined })
}
