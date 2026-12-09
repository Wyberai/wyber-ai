import { supabaseSubStore } from '@/lib/app-functions/sub-store'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { decrypt } from '@/lib/secrets-crypto'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { handleAppFunction } from '@/lib/app-functions/handler'
import { supabaseAppFnStore } from '@/lib/app-functions/store'
import { receiptSender } from '@/lib/app-functions/send-receipts'

// The platform function gateway for published web apps (payments first). Called from the visitor's browser inside a sandboxed page, so it answers any
// origin and uses no cookies. What it will do is fixed (see lib/app-functions/handler.ts); the keys are the project owner's, held in their vault.
// Off unless NEXT_PUBLIC_APP_FUNCTIONS=on.
export const maxDuration = 30

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
const MAX_BODY = 8_000

export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }) }

export async function POST(req: NextRequest) {
  if (!appFunctionsEnabled()) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404, headers: CORS })
  const text = await req.text().catch(() => '')
  if (text.length > MAX_BODY) return NextResponse.json({ ok: false, error: 'Too large.' }, { status: 413, headers: CORS })
  let body: unknown = null
  try { body = JSON.parse(text) } catch { /* handled below */ }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const admin = await createAdminClient()
  const r = await handleAppFunction(body, { store: supabaseAppFnStore(admin, decrypt), ip, allow: (key, max, windowMs) => rateLimit(key, max, windowMs).allowed, onPaid: receiptSender(admin), onKeyRefused: tellOwnerKeyRefused, subs: supabaseSubStore(admin, decrypt) })
  return NextResponse.json(r.body, { status: r.status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
}

// The owner's payment key was refused by the provider: raise it as an alert in the same place a visitor's browser error lands (an email to the
// owner and a banner in the editor), at most once a day for the same problem.
async function tellOwnerKeyRefused(project: { id: string }, provider: string): Promise<void> {
  const name = provider === 'razorpay' ? 'Razorpay' : provider === 'stripe' ? 'Stripe' : 'Dodo Payments'
  await fetch('https://wyberai.com/api/app-errors', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({ projectId: project.id, message: `Payments are off: ${name} does not accept the key saved for this app. Open Payments, paste the key again, and visitors can pay.`, path: 'payments' }),
  })
}
