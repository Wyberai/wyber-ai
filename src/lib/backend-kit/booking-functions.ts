// The two server functions of the booking backend, as source text: they run in the owner's Supabase (Deno), not in this
// app. Private keys are read from that project's secrets and never reach the browser. booking-kit.test.ts runs them.

const KEYS = `
const env = (name: string) => Deno.env.get(name) ?? ''
// Newer Supabase projects provide key dictionaries; older ones the two single keys.
const key = (dictionary: string, legacy: string) => {
  try { return JSON.parse(env(dictionary)).default || env(legacy) } catch { return env(legacy) }
}
const adminClient = () => createClient(env('SUPABASE_URL'), key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'))
`

export const CREATE_PAYMENT_FUNCTION = `import { createClient } from 'npm:@supabase/supabase-js@2'
${KEYS}
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Starts a payment for one of the signed-in customer's own unpaid bookings. The amount comes from the database.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const authorization = req.headers.get('Authorization') ?? ''
  const asCaller = createClient(env('SUPABASE_URL'), key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authorization } } })
  const { data: { user } } = await asCaller.auth.getUser(authorization.replace(/^Bearer /i, ''))
  if (!user) return reply(401, { error: 'Sign in first' })
  const { bookingId } = await req.json().catch(() => ({}))
  if (typeof bookingId !== 'string') return reply(400, { error: 'Missing booking' })

  // Read as the caller, so the database's own rules apply; then require that it is theirs.
  const { data: booking } = await asCaller.from('bookings').select('id, customer_id, amount_paise, status, payment_order_id').eq('id', bookingId).maybeSingle()
  if (!booking || booking.customer_id !== user.id) return reply(404, { error: 'Booking not found' })
  if (booking.status !== 'pending') return reply(409, { error: 'This booking cannot be paid' })

  const keyId = env('RAZORPAY_KEY_ID')
  // One order per booking: paying an older order must not be treated as a different one.
  if (booking.payment_order_id) return reply(200, { orderId: booking.payment_order_id, amount: booking.amount_paise, keyId })

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(keyId + ':' + env('RAZORPAY_KEY_SECRET')), 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: booking.amount_paise, currency: 'INR', receipt: booking.id, notes: { booking_id: booking.id } }),
  })
  if (!res.ok) return reply(502, { error: 'The payment service refused the request' })
  const order = await res.json()

  const admin = adminClient()
  await admin.from('bookings').update({ payment_order_id: order.id }).eq('id', booking.id).is('payment_order_id', null)
  // If two requests raced, both must use the order that was saved.
  const { data: saved } = await admin.from('bookings').select('payment_order_id').eq('id', booking.id).single()
  if (!saved?.payment_order_id) return reply(500, { error: 'Could not start the payment' })
  return reply(200, { orderId: saved.payment_order_id, amount: booking.amount_paise, keyId })
})
`

export const PAYMENT_WEBHOOK_FUNCTION = `import { createClient } from 'npm:@supabase/supabase-js@2'
${KEYS}
async function signatureMatches(body: string, signature: string, secret: string): Promise<boolean> {
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature)) return false
  const encoder = new TextEncoder()
  const hmac = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const bytes = new Uint8Array(signature.match(/../g)!.map(h => parseInt(h, 16)))
  return crypto.subtle.verify('HMAC', hmac, bytes, encoder.encode(body))
}

// Receives Razorpay's notices. Only a correctly signed one is believed, and the database ignores repeats.
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const body = await req.text()
  if (!(await signatureMatches(body, req.headers.get('x-razorpay-signature') ?? '', env('RAZORPAY_WEBHOOK_SECRET')))) {
    return new Response('Invalid signature', { status: 401 })
  }
  let event: any
  try { event = JSON.parse(body) } catch { return new Response('Bad request', { status: 400 }) }
  if (event.event !== 'order.paid') return new Response('Ignored', { status: 200 })

  const order = event.payload?.order?.entity
  const bookingId = order?.notes?.booking_id
  if (!order || typeof bookingId !== 'string') return new Response('Ignored', { status: 200 })

  const admin = adminClient()
  const eventId = req.headers.get('x-razorpay-event-id') || 'order.paid:' + order.id
  const { data: outcome, error } = await admin.rpc('record_payment', {
    p_event_id: eventId, p_booking_id: bookingId, p_order_id: order.id, p_amount: order.amount_paid, p_currency: order.currency,
  })
  // A failure here must be retried by the payment service.
  if (error) return new Response('Could not record the payment', { status: 500 })

  if (outcome === 'paid' && env('RESEND_API_KEY') && env('MAIL_FROM')) {
    try {
      const { data: booking } = await admin.from('bookings').select('customer_id, starts_at').eq('id', bookingId).single()
      const { data: found } = await admin.auth.admin.getUserById(booking.customer_id)
      if (found?.user?.email) {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: env('MAIL_FROM'), to: found.user.email, subject: 'Your booking is confirmed', text: 'We received your payment. Your booking is on ' + new Date(booking.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' (India time).' }),
        })
      }
    } catch { /* the payment is recorded; a failed email must not make the service send it again */ }
  } else if (outcome !== 'paid' && outcome !== 'duplicate') {
    console.error('Payment needs a look: ' + outcome + ' for booking ' + bookingId)
  }
  return new Response(String(outcome), { status: 200 })
})
`
