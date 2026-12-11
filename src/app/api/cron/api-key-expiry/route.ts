import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { notify } from '@/lib/push'
import { daysLeft, keysToWarn, type KeyRow } from '@/lib/ops/api-key-expiry'

// Daily at 03:10 UTC (vercel.json). Rings the bell (and the phone, if the owner has the app) for each API key that is in use and expires
// within 7 days, once per key. Nothing is sent for keys that are unused, revoked or far from expiring. ?dry=1 lists who would be told.
export const maxDuration = 120

const WEEK = 8 * 86_400_000

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dry = req.nextUrl.searchParams.get('dry') === '1'
  const db = createServiceClient()
  const now = Date.now()
  const { data } = await db.from('api_keys').select('id, user_id, name, active, expires_at, last_used_at')
    .eq('active', true).not('expires_at', 'is', null)
    .gt('expires_at', new Date(now).toISOString()).lt('expires_at', new Date(now + 7 * 86_400_000).toISOString()).limit(500)
  const due = keysToWarn((data ?? []) as KeyRow[], now)

  const told: string[] = []
  for (const k of due) {
    const { data: already } = await db.from('notifications').select('id').eq('user_id', k.user_id).eq('type', 'api_key_expiring')
      .gte('created_at', new Date(now - WEEK).toISOString()).filter('payload->>keyId', 'eq', k.id).limit(1)
    if (already?.length) continue
    told.push(k.id)
    if (dry) continue
    await notify(db, k.user_id, 'api_key_expiring', { keyId: k.id, keyName: (k.name ?? 'An API key').slice(0, 60), days: daysLeft(k.expires_at!, now), expiresAt: k.expires_at })
  }
  return NextResponse.json({ ok: true, dry, checked: due.length, told: told.length })
}
