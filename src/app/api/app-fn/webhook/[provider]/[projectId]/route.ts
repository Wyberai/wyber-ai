import { supabaseSubStore } from '@/lib/app-functions/sub-store'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { decrypt } from '@/lib/secrets-crypto'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { handleWebhook } from '@/lib/app-functions/handler'
import { supabaseAppFnStore } from '@/lib/app-functions/store'
import { receiptSender } from '@/lib/app-functions/send-receipts'

// Where a payment provider tells us a payment happened. The body is read as raw text because the signature is over those exact bytes.
// Nothing is believed until the signature has been checked with the owner's webhook secret.
export const maxDuration = 30

export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string; projectId: string }> }) {
  if (!appFunctionsEnabled()) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 })
  const { provider, projectId } = await params
  const raw = (await req.text().catch(() => '')).slice(0, 200_000)
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const admin = await createAdminClient()
  const r = await handleWebhook(provider, projectId, raw, n => req.headers.get(n), { store: supabaseAppFnStore(admin, decrypt), ip, allow: (key, max, windowMs) => rateLimit(key, max, windowMs).allowed, onPaid: receiptSender(admin), subs: supabaseSubStore(admin, decrypt) })
  return NextResponse.json(r.body, { status: r.status, headers: { 'Cache-Control': 'no-store' } })
}
