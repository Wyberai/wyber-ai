// Opens published apps in a headless browser and, where one crashes or shows nothing, raises the same "problem in your app"
// alert a visitor's error raises. The owner fixes it from the Problems list; nothing is changed here. No model is called.
// OFF until APP_NIGHTLY_CHECK=on. ?dry=1 reports what it would do and writes nothing.
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { openAndWatch } from '@/lib/ops/nightly-check'
import { notifyPush } from '@/lib/push'

export const maxDuration = 300

const PER_RUN = 25
const DAY_MS = 24 * 60 * 60 * 1000

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  if (!dry && process.env.APP_NIGHTLY_CHECK !== 'on') return NextResponse.json({ skipped: true, reason: 'APP_NIGHTLY_CHECK is not on' })
  const admin = await createAdminClient()

  const published = () => admin.from('projects').select('id, name, user_id, published_url', { count: 'exact' }).eq('is_public', true).neq('project_type', 'mobile')
  const { count } = await published().limit(1)
  // A different slice each night, so every app is reached in turn.
  const from = count && count > PER_RUN ? (Math.floor(Date.now() / DAY_MS) * PER_RUN) % count : 0
  const { data: projects } = await published().order('id').range(from, from + PER_RUN - 1)

  const found: { projectId: string; problem: string }[] = []
  const started = Date.now()
  for (const p of projects ?? []) {
    if (Date.now() - started > 240_000) break
    const { data: page } = await admin.storage.from('published-apps').download(`${p.id}/index.html`)
    if (!page) continue
    const problem = await openAndWatch(await page.text(), p.published_url ?? undefined).catch(() => null)
    if (!problem) continue
    found.push({ projectId: p.id, problem })
    if (dry) continue
    const { data: recent } = await admin.from('notifications').select('id').eq('user_id', p.user_id).eq('type', 'app_error')
      .gte('created_at', new Date(Date.now() - 3 * DAY_MS).toISOString())
      .filter('payload->>projectId', 'eq', p.id).filter('payload->>fingerprint', 'eq', 'nightly-check').limit(1)
    if (recent?.length) continue
    const payload = { projectId: p.id, projectName: p.name, message: problem, path: '/', fingerprint: 'nightly-check', count: 1, lastSeen: new Date().toISOString() }
    await admin.from('notifications').insert({ user_id: p.user_id, type: 'app_error', payload })
    await notifyPush(admin, p.user_id, 'app_error', payload).catch(() => {})
  }
  return NextResponse.json({ dry, checked: projects?.length ?? 0, found })
}
