// The booking screens added to the owner's app, as source text: they run in that app, not in this one. They are fixed and
// tested rather than written by a model each time. They only use the public key; what a person may see or change is
// decided by the database rules (booking-schema.ts), never by these screens. They never mark anything as paid.
//
// No template literals inside these sources: each one is itself a template literal here.

export const CLIENT_TS = String.raw`import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from './config'

export const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  // A published app runs in an isolated frame where the browser's lock feature is refused, so sign-in does not use it.
  auth: { storageKey: 'wyber-booking-auth', lock: async <T,>(_name: string, _wait: number, run: () => Promise<T>) => run() },
})
`

export const SHARED_TSX = String.raw`import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { db } from './client'
import './booking.css'

export const money = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** null while loading, then the session or false. */
export function useSession(): Session | false | null {
  const [session, setSession] = useState<Session | false | null>(null)
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSession(data.session ?? false))
    const { data } = db.auth.onAuthStateChange((_event, next) => setSession(next ?? false))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

/** The screens take their colours from the app they sit in. */
export function Page({ title, children, session }: { title: string; children: ReactNode; session: Session | false | null }) {
  const [colours, setColours] = useState<Record<string, string>>({})
  useEffect(() => {
    const style = getComputedStyle(document.body)
    const clear = /rgba\(.*, 0\)$|transparent/.test(style.backgroundColor)
    setColours({ '--wb-ink': style.color, '--wb-paper': clear ? '#fff' : style.backgroundColor })
  }, [])
  return (
    <div className="wb" style={colours as never}>
      <header className="wb-top">
        <a href="#/">Back</a>
        {session ? <button type="button" className="wb-link" onClick={() => db.auth.signOut()}>Sign out</button> : null}
      </header>
      <main className="wb-main">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  )
}

export function SignIn({ why }: { why: string }) {
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMessage(null)
    try {
      const { data, error } = creating ? await db.auth.signUp({ email, password }) : await db.auth.signInWithPassword({ email, password })
      if (error) setMessage({ bad: true, text: error.message })
      else if (creating && !data.session) { setCreating(false); setMessage({ bad: false, text: 'Check your email and confirm your address. Then come back here and sign in.' }) }
    } catch { setMessage({ bad: true, text: 'Could not reach the server. Try again.' }) }
    finally { setBusy(false) }
  }
  return (
    <form className="wb-card" onSubmit={submit}>
      <h2>{creating ? 'Create an account' : 'Sign in'}</h2>
      <p className="wb-quiet">{why}</p>
      <label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" required minLength={8} autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      {message ? <p role={message.bad ? 'alert' : 'status'} className={message.bad ? 'wb-bad' : 'wb-good'}>{message.text}</p> : null}
      <button type="submit" className="wb-primary" disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="wb-link" onClick={() => { setCreating(!creating); setMessage(null) }}>{creating ? 'I already have an account' : 'Create an account'}</button>
    </form>
  )
}
`

export const CUSTOMER_TSX = String.raw`import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db } from './client'
import { BUSINESS_NAME } from './config'
import { Page, SignIn, money, useSession, when } from './shared'

interface Service { id: string; name: string; price_paise: number; duration_minutes: number }
interface Booking { id: string; service_id: string; starts_at: string; amount_paise: number; status: 'pending' | 'paid' | 'cancelled' }
interface Invoice { number: number; booking_id: string; issued_at: string }

const CHECKOUT = 'https://checkout.razorpay.com/v1/checkout.js'
function loadCheckout(): Promise<boolean> {
  const w = window as unknown as { Razorpay?: unknown }
  if (w.Razorpay) return Promise.resolve(true)
  return new Promise(done => {
    const script = document.createElement('script')
    script.src = CHECKOUT
    script.onload = () => done(Boolean(w.Razorpay))
    script.onerror = () => { script.remove(); done(false) }
    document.body.appendChild(script)
  })
}

export default function CustomerPage() {
  const session = useSession()
  const [services, setServices] = useState<Service[] | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [serviceId, setServiceId] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  const me = session ? session.user.id : ''

  useEffect(() => {
    db.from('services').select('id, name, price_paise, duration_minutes').eq('active', true).order('name')
      .then(({ data, error }) => { setServices(data ?? []); if (error) setProblem('Could not load the services. Reload the page to try again.') })
  }, [session])

  const loadMine = useCallback(async () => {
    if (!me) { setBookings([]); setInvoices([]); return [] as Booking[] }
    // The business owner may see everyone's, so this page asks for its own explicitly.
    const mine = await db.from('bookings').select('id, service_id, starts_at, amount_paise, status').eq('customer_id', me).order('starts_at')
    const bills = await db.from('invoices').select('number, booking_id, issued_at').eq('customer_id', me)
    if (mine.error) setProblem('Could not load your bookings.')
    setBookings(mine.data ?? []); setInvoices(bills.data ?? [])
    return (mine.data ?? []) as Booking[]
  }, [me])
  useEffect(() => { void loadMine() }, [loadMine])

  const book = async (e: FormEvent) => {
    e.preventDefault()
    setProblem(''); setNotice('')
    const start = new Date(startsAt)
    if (!(start.getTime() > Date.now())) { setProblem('Choose a time in the future.'); return }
    setBusy(true)
    const { error } = await db.from('bookings').insert({ service_id: serviceId, starts_at: start.toISOString(), customer_name: name.trim(), customer_phone: phone.trim() })
    setBusy(false)
    if (error) { setProblem(error.code === '23505' || error.code === '23P01' ? 'That time is already taken. Choose another.' : 'The booking was not made: ' + error.message); return }
    setStartsAt(''); setNotice('Booked. Pay below to confirm it.')
    await loadMine()
  }

  const cancel = async (id: string) => {
    setProblem(''); setNotice('')
    const { data, error } = await db.rpc('cancel_booking', { booking: id })
    if (error || !data) setProblem('This booking could not be cancelled.')
    await loadMine()
  }

  // A payment counts only when the payment service tells the server. This waits for that, and never decides it here.
  const waitForPayment = async (id: string) => {
    setNotice('Checking your payment…')
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 2000))
      const mine = await loadMine()
      if (mine.find(b => b.id === id)?.status === 'paid') { setNotice('Payment received. Your booking is confirmed.'); return }
    }
    setNotice('Your payment is not confirmed yet. Check this page again shortly. Do not pay twice.')
  }

  const pay = async (id: string) => {
    setProblem(''); setNotice(''); setBusy(true)
    try {
      const { data, error } = await db.functions.invoke('create-payment', { body: { bookingId: id } })
      if (error || !data?.orderId) { setProblem('The payment could not be started. Try again in a moment.'); return }
      if (!(await loadCheckout())) { setProblem('The payment window could not load. Check your connection or ad blocker.'); return }
      const Checkout = (window as unknown as { Razorpay: new (options: object) => { open: () => void } }).Razorpay
      new Checkout({ key: data.keyId, order_id: data.orderId, amount: data.amount, currency: 'INR', name: BUSINESS_NAME, prefill: { email: session ? session.user.email : '' }, handler: () => { void waitForPayment(id) } }).open()
    } catch { setProblem('The payment window could not open.') }
    finally { setBusy(false) }
  }

  const nameOf = (id: string) => services?.find(s => s.id === id)?.name ?? 'Service'

  return (
    <Page title={'Book with ' + BUSINESS_NAME} session={session}>
      {problem ? <p role="alert" className="wb-bad">{problem}</p> : null}
      {notice ? <p role="status" className="wb-good">{notice}</p> : null}
      {services === null ? <p className="wb-quiet">Loading…</p> : services.length === 0 ? <p className="wb-quiet">No services can be booked yet.</p> : (
        <ul className="wb-list">
          {services.map(s => (
            <li key={s.id}><span>{s.name}<span className="wb-quiet">{s.duration_minutes} minutes</span></span><strong>{money(s.price_paise)}</strong></li>
          ))}
        </ul>
      )}
      {session === null ? null : !session ? <SignIn why="Sign in to choose a time and see your bookings." /> : (
        <>
          {services && services.length > 0 ? (
            <form className="wb-card" onSubmit={book}>
              <h2>Choose a time</h2>
              <label>Service<select required value={serviceId} onChange={e => setServiceId(e.target.value)}><option value="">Select…</option>{services.map(s => <option key={s.id} value={s.id}>{s.name} · {money(s.price_paise)}</option>)}</select></label>
              <label>Date and time<input type="datetime-local" required value={startsAt} onChange={e => setStartsAt(e.target.value)} /></label>
              <label>Your name<input required maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
              <label>Phone number<input type="tel" required maxLength={20} autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} /></label>
              <button type="submit" className="wb-primary" disabled={busy}>Book</button>
            </form>
          ) : null}
          <h2>Your bookings</h2>
          {bookings.length === 0 ? <p className="wb-quiet">You have no bookings yet.</p> : (
            <ul className="wb-list">
              {bookings.map(b => {
                const invoice = invoices.find(i => i.booking_id === b.id)
                return (
                  <li key={b.id}>
                    <span>{nameOf(b.service_id)}<span className="wb-quiet">{when(b.starts_at)} · {money(b.amount_paise)}{invoice ? ' · Invoice ' + invoice.number : ''}</span></span>
                    {b.status === 'pending' ? (
                      <span className="wb-actions">
                        <button type="button" className="wb-primary" disabled={busy} onClick={() => pay(b.id)}>Pay</button>
                        <button type="button" onClick={() => cancel(b.id)}>Cancel</button>
                      </span>
                    ) : <span className="wb-tag">{b.status === 'paid' ? 'Paid' : 'Cancelled'}</span>}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </Page>
  )
}
`

export const OWNER_TSX = String.raw`import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db } from './client'
import { Page, SignIn, money, useSession, when } from './shared'

interface Service { id: string; name: string; price_paise: number; duration_minutes: number; active: boolean }
interface Booking { id: string; service_id: string; starts_at: string; amount_paise: number; status: 'pending' | 'paid' | 'cancelled'; customer_name: string; customer_phone: string }

export default function OwnerPage() {
  const session = useSession()
  const me = session ? session.user.id : ''
  const [owner, setOwner] = useState<boolean | null>(null)
  const [services, setServices] = useState<Service[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [showPast, setShowPast] = useState(false)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [minutes, setMinutes] = useState('30')
  const [problem, setProblem] = useState('')

  const load = useCallback(async () => {
    const a = await db.from('services').select('id, name, price_paise, duration_minutes, active').order('name')
    const b = await db.from('bookings').select('id, service_id, starts_at, amount_paise, status, customer_name, customer_phone').order('starts_at')
    if (a.error || b.error) setProblem('Could not load. Reload the page to try again.')
    setServices(a.data ?? []); setBookings(b.data ?? [])
  }, [])

  useEffect(() => {
    setOwner(null)
    if (!me) return
    db.from('business_owners').select('user_id').eq('user_id', me).maybeSingle().then(({ data, error }) => {
      if (error) setProblem('Could not check your access.')
      setOwner(Boolean(data))
      if (data) void load()
    })
  }, [me, load])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    setProblem('')
    const paise = Math.round(Number(price) * 100)
    if (!(paise > 0)) { setProblem('Enter a price above zero.'); return }
    const { error } = await db.from('services').insert({ name: name.trim(), price_paise: paise, duration_minutes: Number(minutes) })
    if (error) { setProblem('The service was not added: ' + error.message); return }
    setName(''); setPrice('')
    await load()
  }
  const toggle = async (s: Service) => {
    const { error } = await db.from('services').update({ active: !s.active }).eq('id', s.id)
    if (error) setProblem('That change was not saved.')
    await load()
  }
  const cancel = async (id: string) => {
    const { data, error } = await db.rpc('cancel_booking', { booking: id })
    if (error || !data) setProblem('This booking could not be cancelled.')
    await load()
  }

  const nameOf = (id: string) => services.find(s => s.id === id)?.name ?? 'Service'
  const shown = bookings.filter(b => showPast || (new Date(b.starts_at).getTime() > Date.now() - 86400000 && b.status !== 'cancelled'))

  return (
    <Page title="Manage bookings" session={session}>
      {problem ? <p role="alert" className="wb-bad">{problem}</p> : null}
      {session === null ? null : !session ? <SignIn why="Sign in with the business owner account." /> : owner === null ? <p className="wb-quiet">Loading…</p> : !owner ? (
        <p className="wb-card">This account does not manage the business. Sign out and use the owner account.</p>
      ) : (
        <>
          <h2>Bookings</h2>
          <label className="wb-check"><input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} />Show past and cancelled</label>
          {shown.length === 0 ? <p className="wb-quiet">No bookings to show.</p> : (
            <ul className="wb-list">
              {shown.map(b => (
                <li key={b.id}>
                  <span>{b.customer_name || 'No name given'}<span className="wb-quiet">{nameOf(b.service_id)} · {when(b.starts_at)} · {money(b.amount_paise)}</span>{b.customer_phone ? <a className="wb-quiet" href={'tel:' + b.customer_phone}>{b.customer_phone}</a> : null}</span>
                  <span className="wb-actions">
                    <span className="wb-tag">{b.status === 'paid' ? 'Paid' : b.status === 'cancelled' ? 'Cancelled' : 'Not paid'}</span>
                    {b.status === 'pending' ? <button type="button" onClick={() => cancel(b.id)}>Cancel</button> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <h2>Services</h2>
          {services.length === 0 ? <p className="wb-quiet">Add your first service below.</p> : (
            <ul className="wb-list">
              {services.map(s => (
                <li key={s.id}>
                  <span>{s.name}<span className="wb-quiet">{money(s.price_paise)} · {s.duration_minutes} minutes{s.active ? '' : ' · Hidden'}</span></span>
                  <button type="button" onClick={() => toggle(s)}>{s.active ? 'Hide' : 'Show'}</button>
                </li>
              ))}
            </ul>
          )}
          <form className="wb-card" onSubmit={add}>
            <h2>Add a service</h2>
            <label>Name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
            <label>Price in rupees<input type="number" inputMode="decimal" min="1" step="0.01" required value={price} onChange={e => setPrice(e.target.value)} /></label>
            <label>Length in minutes<input type="number" min="5" max="1440" required value={minutes} onChange={e => setMinutes(e.target.value)} /></label>
            <button type="submit" className="wb-primary">Add service</button>
          </form>
        </>
      )}
    </Page>
  )
}
`

export const GATE_TSX = String.raw`import { useEffect, useState, type ReactNode } from 'react'
import CustomerPage from './CustomerPage'
import OwnerPage from './OwnerPage'
import './booking.css'

// The booking pages live at #/book and #/book/manage. Every other address shows the app as before.
export default function BookingGate({ children }: { children: ReactNode }) {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const changed = () => setHash(window.location.hash)
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  if (hash === '#/book/manage') return <OwnerPage />
  if (hash === '#/book') return <CustomerPage />
  return <>{children}<a className="wb-open" href="#/book">Book online</a></>
}
`

export const BOOKING_CSS = `.wb { min-height: 100vh; background: var(--wb-paper, #fff); color: var(--wb-ink, #111); line-height: 1.5; text-align: left; }
.wb * { box-sizing: border-box; }
.wb-top { display: flex; justify-content: space-between; align-items: center; max-width: 640px; margin: 0 auto; padding: 12px 20px; }
.wb-top a { color: inherit; }
.wb-main { max-width: 640px; margin: 0 auto; padding: 8px 20px 64px; }
.wb h1 { font-size: 1.6rem; font-weight: 700; margin: 8px 0 20px; }
.wb h2 { font-size: 1.1rem; font-weight: 600; margin: 24px 0 8px; }
.wb-card { border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 10px; padding: 16px; margin: 20px 0; }
.wb-card h2 { margin-top: 0; }
.wb label { display: block; margin: 12px 0; font-size: 0.95rem; }
.wb input:not([type=checkbox]), .wb select { display: block; width: 100%; margin-top: 4px; padding: 10px; font: inherit; color: inherit; background: var(--wb-paper, #fff); border: 1px solid color-mix(in srgb, currentColor 30%, transparent); border-radius: 8px; }
.wb .wb-check { display: flex; gap: 8px; align-items: center; }
.wb button { font: inherit; color: inherit; background: transparent; border: 1px solid color-mix(in srgb, currentColor 30%, transparent); border-radius: 8px; padding: 8px 14px; cursor: pointer; }
.wb button:disabled { opacity: 0.5; cursor: default; }
.wb button.wb-primary { background: var(--wb-ink, #111); color: var(--wb-paper, #fff); border-color: var(--wb-ink, #111); font-weight: 600; }
.wb button.wb-link { border: none; padding: 8px 0; margin-left: 12px; text-decoration: underline; }
.wb-list { list-style: none; margin: 0; padding: 0; }
.wb-list li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent); }
.wb-list li > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.wb-quiet { display: block; opacity: 0.72; font-size: 0.9rem; color: inherit; }
.wb-actions { display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
.wb-tag { font-size: 0.85rem; font-weight: 600; }
.wb-good { border-left: 3px solid #15803d; padding-left: 10px; }
.wb-bad { border-left: 3px solid #b91c1c; padding-left: 10px; }
.wb-open { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; background: #111; color: #fff; border: 1px solid rgba(255,255,255,0.35); border-radius: 999px; padding: 12px 18px; font: 600 15px/1 system-ui, sans-serif; text-decoration: none; }
`
