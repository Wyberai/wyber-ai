// Putting the booking backend into the owner's own Supabase project. Server only. Used by the trial setup screen
// (BOOKING_BACKEND_SETUP, off by default). It has been tested against a stand-in for Supabase, not a real account.

import { runSql, setProjectSecrets, deployEdgeFunction } from '@/lib/supabase-management'
import { BOOKING_SCHEMA_SQL } from './booking-schema'
import { CREATE_PAYMENT_FUNCTION, PAYMENT_WEBHOOK_FUNCTION } from './booking-functions'

export const KIT_TABLES = ['business_owners', 'services', 'bookings', 'invoices', 'payment_events']
const MARK = 'wyber-booking-kit'

export interface BookingSecrets {
  RAZORPAY_KEY_ID: string
  RAZORPAY_KEY_SECRET: string
  RAZORPAY_WEBHOOK_SECRET: string
  RESEND_API_KEY?: string
  MAIL_FROM?: string
}

export interface InstallResult {
  /** The address to give the payment service for its notices. */
  webhookUrl: string
}

export const webhookUrlFor = (ref: string) => `https://${ref}.supabase.co/functions/v1/payment-webhook`

const checkRef = (ref: string) => { if (!/^[a-z0-9]{15,40}$/.test(ref)) throw new Error('That does not look like a Supabase project') }

async function kitRows(token: string, ref: string): Promise<{ name: string; mark: string }[]> {
  const names = KIT_TABLES.map(t => `'${t}'`).join(', ')
  const rows = (await runSql(token, ref, `select c.relname as name, coalesce(obj_description(c.oid, 'pg_class'), '') as mark from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in (${names})`)) as { name: string; mark: string }[]
  if (!Array.isArray(rows)) throw new Error('Could not check the database, so nothing was changed')
  return rows
}

export type BookingTables =
  | { status: 'none' }
  | { status: 'installed' }
  | { status: 'partial' }
  /** Tables with these names that the kit did not make. The kit will not touch this database. */
  | { status: 'taken'; names: string[] }

/** What is in the database now. It reads only, and says nothing about the functions or keys. */
export async function bookingTablesState(token: string, ref: string): Promise<BookingTables> {
  checkRef(ref)
  const rows = await kitRows(token, ref)
  const foreign = rows.filter(r => r.mark !== MARK).map(r => r.name)
  if (foreign.length) return { status: 'taken', names: foreign }
  return { status: rows.length === 0 ? 'none' : rows.length >= KIT_TABLES.length ? 'installed' : 'partial' }
}

/** Makes an existing account in the owner's project the person who runs the business. False when there is no such account. */
export async function addBusinessOwner(token: string, ref: string, email: string): Promise<boolean> {
  checkRef(ref)
  const clean = email.trim().toLowerCase()
  // Strict on purpose: this goes into SQL. Quotes, spaces and backslashes are never accepted.
  if (clean.length > 200 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(clean)) throw new Error('Enter a valid email address')
  const tables = await bookingTablesState(token, ref)
  if (tables.status !== 'installed') throw new Error('Set up the database first')
  const rows = (await runSql(token, ref, `with found as (select id from auth.users where lower(email) = '${clean}'), added as (insert into public.business_owners (user_id) select id from found on conflict (user_id) do nothing) select count(*)::int as n from found`)) as { n: number }[]
  return Array.isArray(rows) && Number(rows[0]?.n) > 0
}

export async function installBookingBackend(token: string, ref: string, secrets: BookingSecrets, onStep: (step: string) => void = () => {}): Promise<InstallResult> {
  checkRef(ref)
  for (const name of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'] as const) {
    if (!secrets[name]?.trim()) throw new Error(`${name} is required`)
  }
  // Only test keys while this is on trial: no real money can move.
  if (!secrets.RAZORPAY_KEY_ID.startsWith('rzp_test_')) throw new Error('Use Razorpay test keys while this is on trial')

  // "create table if not exists" would quietly keep a different table with the same name and then change who can use it.
  // So a project that already has any of these names, not made by this kit, is left completely alone.
  const rows = await kitRows(token, ref)
  const foreign = rows.filter(r => r.mark !== MARK).map(r => r.name)
  if (foreign.length) throw new Error(`This database already has tables named ${foreign.join(', ')}. Nothing was changed. Use an empty Supabase project.`)

  // One request, so a failure leaves no half-built database.
  await runSql(token, ref, `begin;\n${BOOKING_SCHEMA_SQL}\n${KIT_TABLES.map(t => `comment on table public.${t} is '${MARK}';`).join('\n')}\ncommit;`)
  onStep('tables')
  await setProjectSecrets(token, ref, Object.entries(secrets).filter(([, v]) => !!v?.trim()).map(([name, value]) => ({ name, value: value.trim() })))
  onStep('secrets')
  await deployEdgeFunction(token, ref, { slug: 'create-payment', source: CREATE_PAYMENT_FUNCTION, verifyJwt: true })
  onStep('create-payment')
  // The payment service has no Supabase sign-in; the function checks its signature itself.
  await deployEdgeFunction(token, ref, { slug: 'payment-webhook', source: PAYMENT_WEBHOOK_FUNCTION, verifyJwt: false })
  onStep('payment-webhook')
  return { webhookUrl: webhookUrlFor(ref) }
}
