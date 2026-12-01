// Setting up the booking backend (lib/backend-kit) in the project owner's own Supabase. A trial, off unless
// BOOKING_BACKEND_SETUP=on. The private keys typed on the screen pass through to the owner's Supabase secrets: this route
// never stores them, never logs them and never sends them back.

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { projectRole } from '@/lib/project-access'
import { getAnonConnector, getMgmtToken } from '@/lib/rls-scan-project'
import { rateLimit } from '@/lib/rate-limit'
import { addBusinessOwner, bookingTablesState, installBookingBackend, webhookUrlFor, type BookingSecrets } from '@/lib/backend-kit/install'

export const maxDuration = 120

const enabled = () => process.env.BOOKING_BACKEND_SETUP === 'on'
/** WyberAi's own database. It is never a customer's project. */
const platformRef = () => (process.env.NEXT_PUBLIC_SUPABASE_URL || '').match(/https:\/\/([a-z0-9]+)\.supabase/i)?.[1] ?? ''
const SECRET_FIELDS = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'RESEND_API_KEY', 'MAIL_FROM'] as const
const STEP_NAMES: Record<string, string> = { tables: 'the database tables', secrets: 'the private keys', 'create-payment': 'the payment function', 'payment-webhook': 'the payment notice function' }

type Target =
  | { stop: NextResponse }
  | { stop?: undefined; userId: string; ref: string; token: string }

const state = (name: string, extra: Record<string, unknown> = {}) => NextResponse.json({ state: name, ...extra })
const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })

/** Only the project's owner, and only a Supabase project they connected with setup access. */
async function target(projectId: unknown): Promise<Target> {
  if (!enabled()) return { stop: state('off') }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { stop: refuse(401, 'Sign in first') }
  if (typeof projectId !== 'string' || !projectId) return { stop: refuse(400, 'Missing project') }
  const { exists, role } = await projectRole(await createAdminClient(), user.id, projectId)
  if (!exists || role !== 'owner') return { stop: refuse(404, 'Project not found') }
  const connection = await getAnonConnector(supabase, projectId, user.id)
  if (!connection?.ref) return { stop: state('not-connected') }
  if (connection.ref === platformRef()) return { stop: refuse(403, 'That project cannot be changed.') }
  const token = await getMgmtToken(supabase, projectId, user.id)
  if (!token) return { stop: state('no-setup-access', { ref: connection.ref }) }
  return { userId: user.id, ref: connection.ref, token }
}

/** Supabase's own error text can repeat what was sent, so it is turned into plain words. */
function explain(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e)
  if (/\b(401|403)\b/.test(text)) return 'Supabase refused. WyberAi may not have been given permission for this step (database, secrets or server functions).'
  if (/Supabase Management API|Supabase (did not|could not)/.test(text)) return 'Supabase did not accept this step. Check that the project is running, then try again.'
  return text.slice(0, 300)
}

export async function GET(req: NextRequest) {
  const t = await target(new URL(req.url).searchParams.get('projectId'))
  if (t.stop) return t.stop
  try {
    return state('ready', { ref: t.ref, tables: await bookingTablesState(t.token, t.ref), webhookUrl: webhookUrlFor(t.ref) })
  } catch (e) {
    return refuse(502, explain(e))
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; action?: unknown; ref?: unknown; secrets?: Record<string, unknown>; email?: unknown } | null
  const t = await target(body?.projectId)
  if (t.stop) return t.stop
  if (!rateLimit(`booking-backend:${t.userId}`, 6, 600_000).allowed) return refuse(429, 'Too many tries. Wait a few minutes.')
  // The screen names the project it showed. If the connection changed since, nothing is touched.
  if (body?.ref !== t.ref) return refuse(409, 'The connected Supabase project changed. Close this window and open it again.')

  if (body.action === 'add-owner') {
    try {
      const added = await addBusinessOwner(t.token, t.ref, typeof body.email === 'string' ? body.email : '')
      return added ? NextResponse.json({ ok: true }) : refuse(404, 'No account with that email exists in your Supabase project yet. Sign up with it first.')
    } catch (e) {
      return refuse(400, explain(e))
    }
  }
  if (body.action !== 'install') return refuse(400, 'Unknown action')

  const secrets = Object.fromEntries(SECRET_FIELDS.map(name => [name, typeof body.secrets?.[name] === 'string' ? (body.secrets[name] as string).slice(0, 300) : ''])) as unknown as BookingSecrets
  const done: string[] = []
  try {
    const result = await installBookingBackend(t.token, t.ref, secrets, step => done.push(step))
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    const finished = done.map(s => STEP_NAMES[s] ?? s)
    console.error('[booking-backend] install stopped after:', done.join(',') || 'nothing', 'for', t.ref)
    return NextResponse.json({ error: explain(e), finished }, { status: 400 })
  }
}
