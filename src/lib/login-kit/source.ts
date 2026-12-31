// The sign-in and saved-data code added to a customer's app, as source text: it runs in that app, not in this one. It is fixed and tested rather
// than written by a model each time. It uses only the public key and no packages (plain requests to Supabase), so the same core runs on the web
// and on a phone. Who may see what is decided by the database rules (schema.ts), never by these screens.
//
// No template literals inside these sources: each one is itself a template literal here.

export const CORE_TS = String.raw`// Sign-in and saved data for this app, in your own Supabase project.
// Each signed-in person has a private copy of the app's data that follows them to other devices. The database rules enforce that.
// If the same person changes the same thing on two devices at once, the later save wins.
import { SUPABASE_URL, SUPABASE_KEY } from './config'

export type Device = { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<unknown>; remove(key: string): Promise<unknown> }
export type Session = { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email: string } }
export type SaveState = 'saved' | 'saving' | 'offline' | 'no-table' | 'too-big'
export type SignResult = { ok: true; confirm?: boolean } | { ok: false; message: string }

const SESSION = 'wyber-login:session'
const OWNER = 'wyber-login:owner'
const KEYS = 'wyber-login:keys'
const DIRTY = 'wyber-login:dirty'
const TABLE = '/rest/v1/wyber_saved_data'
const VERIFIER = 'wyber-login:verifier'
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode.apply(null, Array.from(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Sign-in tokens, this kit's own notes and other sign-in systems are never copied to the database. */
export const isAppData = (key: string) => !/^wyber-login|^sb-|(^|[-_:.])(auth|token)([-_:.]|$)/i.test(key)

export function createCloud(device: Device) {
  let session: Session | null = null
  let state: SaveState = 'saved'
  let timer: ReturnType<typeof setTimeout> | undefined
  let loading: Promise<void> | null = null
  let queue: Promise<boolean> = Promise.resolve(true)
  const keys = new Set<string>()
  const dirty = new Set<string>()
  const listeners = new Set<() => void>()

  const tell = () => listeners.forEach(fn => fn())
  const note = (next: SaveState) => { if (next !== state) { state = next; tell() } }
  const readList = async (key: string): Promise<string[]> => { try { const v = JSON.parse((await device.get(key)) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }

  const load = () => {
    if (!loading) loading = (async () => {
      for (const k of await readList(KEYS)) keys.add(k)
      for (const k of await readList(DIRTY)) dirty.add(k)
      try { const s = JSON.parse((await device.get(SESSION)) || 'null'); if (s && s.access_token && s.user) session = s } catch { session = null }
    })()
    return loading
  }
  const remember = async () => {
    await load()
    await device.set(KEYS, JSON.stringify(Array.from(keys)))
    await device.set(DIRTY, JSON.stringify(Array.from(dirty)))
  }

  const call = async (path: string, init: { method?: string; body?: unknown; token?: string; prefer?: string }) => {
    const headers: Record<string, string> = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }
    if (init.token) headers.Authorization = 'Bearer ' + init.token
    if (init.prefer) headers.Prefer = init.prefer
    const res = await fetch(SUPABASE_URL + path, { method: init.method || 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
    const text = await res.text()
    let data: any = null
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    return { ok: res.ok, status: res.status, data }
  }

  const toSession = (data: any): Session => ({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    user: { id: data.user.id, email: data.user.email || '' },
  })
  const keep = async (next: Session | null) => {
    session = next
    if (next) await device.set(SESSION, JSON.stringify(next))
    else await device.remove(SESSION)
  }

  const token = async (): Promise<string | null> => {
    if (!session) return null
    if (session.expires_at * 1000 - Date.now() > 60000) return session.access_token
    const res = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
    if (res.ok && res.data && res.data.access_token) { await keep(toSession(res.data)); return session!.access_token }
    if (res.status === 400 || res.status === 401 || res.status === 403) { await keep(null); tell() }
    return null
  }

  const push = async (): Promise<boolean> => {
    await load()
    if (!session || dirty.size === 0) return true
    const sending = Array.from(dirty)
    try {
      const access = await token()
      if (!access || !session) return false
      note('saving')
      const rows: { user_id: string; key: string; value: string; updated_at: string }[] = []
      const gone: string[] = []
      let big = false
      for (const key of sending) {
        dirty.delete(key)
        const value = await device.get(key)
        if (value === null) gone.push(key)
        else if (value.length > 900000) big = true
        else rows.push({ user_id: session.user.id, key, value, updated_at: new Date().toISOString() })
      }
      let failed = 0
      if (rows.length) {
        const res = await call(TABLE + '?on_conflict=user_id,key', { method: 'POST', body: rows, token: access, prefer: 'resolution=merge-duplicates,return=minimal' })
        if (!res.ok) failed = res.status
      }
      for (const key of gone) {
        const res = await call(TABLE + '?key=eq.' + encodeURIComponent(key), { method: 'DELETE', token: access })
        if (!res.ok) failed = res.status
        else keys.delete(key)
      }
      if (failed) {
        for (const key of sending) dirty.add(key)
        await remember()
        note(failed === 404 ? 'no-table' : 'offline')
        return false
      }
      await remember()
      note(big ? 'too-big' : 'saved')
      return true
    } catch {
      for (const key of sending) dirty.add(key)
      note('offline')
      return false
    }
  }
  const flush = () => { queue = queue.then(push, push); return queue }

  const wrote = (key: string) => {
    if (!isAppData(key)) return
    keys.add(key)
    dirty.add(key)
    remember().catch(() => undefined)
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { flush() }, 800)
  }

  const forget = async () => {
    for (const key of Array.from(keys)) await device.remove(key)
    keys.clear()
    dirty.clear()
  }

  const sync = async () => {
    await load()
    if (!session) return
    try {
      const access = await token()
      if (!access || !session) return
      const owner = await device.get(OWNER)
      // Someone else used this device last: their data is cleared before anything is shown.
      if (owner && owner !== session.user.id) await forget()
      const same = owner === session.user.id
      // The built-in database is told which changes are still waiting here, so it can combine them with other people's.
      const waiting = same && dirty.size && SUPABASE_URL.indexOf('/api/app-cloud/') >= 0 ? '&keep=' + encodeURIComponent(JSON.stringify(Array.from(dirty))) : ''
      const res = await call(TABLE + '?select=key,value' + waiting, { token: access })
      if (!res.ok || !Array.isArray(res.data)) {
        note(res.status === 404 ? 'no-table' : 'offline')
      } else {
        const stored = new Set<string>()
        for (const row of res.data) {
          if (!isAppData(row.key)) continue
          stored.add(row.key)
          if (same && dirty.has(row.key)) continue
          await device.set(row.key, row.value)
          keys.add(row.key)
          dirty.delete(row.key)
        }
        for (const key of Array.from(keys)) {
          if (stored.has(key)) continue
          // Nothing saved yet, or first sign-in here: what is on this device is kept and saved. Otherwise it was deleted elsewhere.
          if (!res.data.length || !same || dirty.has(key)) dirty.add(key)
          else { await device.remove(key); keys.delete(key) }
        }
        note('saved')
      }
      await device.set(OWNER, session.user.id)
      await remember()
      await flush()
    } catch { note('offline') }
  }

  const enter = async (data: any) => { await keep(toSession(data)); await sync(); tell() }
  const reason = (data: any) => String((data && (data.msg || data.error_description || data.message)) || 'That did not work. Try again.')

  return {
    token,
    session: () => session,
    state: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    wrote,
    flush,
    async start() { await load(); await sync() },
    async signIn(email: string, password: string): Promise<SignResult> {
      try {
        const res = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email.trim(), password } })
        if (!res.ok || !res.data || !res.data.access_token) return { ok: false, message: reason(res.data) }
        await enter(res.data)
        return { ok: true }
      } catch { return { ok: false, message: 'Could not reach the server. Check your connection.' } }
    },
    /** The built-in database signs people in with a code sent by email. */
    async sendCode(email: string): Promise<SignResult> {
      try {
        const res = await call('/auth/v1/otp', { method: 'POST', body: { email: email.trim() } })
        return res.ok ? { ok: true } : { ok: false, message: reason(res.data) }
      } catch { return { ok: false, message: 'Could not reach the server. Check your connection.' } }
    },
    async useCode(email: string, code: string): Promise<SignResult> {
      try {
        const res = await call('/auth/v1/verify', { method: 'POST', body: { type: 'email', email: email.trim(), token: code.trim() } })
        if (!res.ok || !res.data || !res.data.access_token) return { ok: false, message: reason(res.data) }
        await enter(res.data)
        return { ok: true }
      } catch { return { ok: false, message: 'Could not reach the server. Check your connection.' } }
    },
    /** Where to send someone to sign in with Google and the like. Only this device can finish it: it keeps the other half of the secret. */
    async providerUrl(provider: string, returnTo: string): Promise<string> {
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)))
      await device.set(VERIFIER, Date.now() + ':' + verifier)
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
      return SUPABASE_URL + '/auth/v1/authorize?provider=' + encodeURIComponent(provider) + '&redirect_to=' + encodeURIComponent(returnTo)
        + '&code_challenge=' + challenge + '&code_challenge_method=s256' + (provider === 'azure' ? '&scopes=email' : '')
    },
    /** Finishes a sign-in that began on this device. A code or error that arrives without one is the app's own and is left alone. */
    async finishProvider(search: string): Promise<{ handled: boolean; message: string }> {
      const params = new URLSearchParams(search)
      const code = params.get('code')
      const failed = params.get('error_description')
      const [began, verifier] = String((await device.get(VERIFIER)) || '').split(':')
      const stale = !!verifier && Date.now() - Number(began) > 600000
      if (stale) await device.remove(VERIFIER)
      if (!verifier || stale || (!code && !failed)) return { handled: false, message: '' }
      await device.remove(VERIFIER)
      if (!code) return { handled: true, message: String(failed) }
      try {
        await load()
        const res = await call('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: code, code_verifier: verifier } })
        if (!res.ok || !res.data || !res.data.access_token) return { handled: true, message: reason(res.data) }
        await enter(res.data)
        return { handled: true, message: '' }
      } catch { return { handled: true, message: 'Could not reach the server. Check your connection.' } }
    },
    async signUp(email: string, password: string): Promise<SignResult> {
      try {
        const res = await call('/auth/v1/signup', { method: 'POST', body: { email: email.trim(), password } })
        if (!res.ok) return { ok: false, message: reason(res.data) }
        if (!res.data || !res.data.access_token) return { ok: true, confirm: true }
        await enter(res.data)
        return { ok: true }
      } catch { return { ok: false, message: 'Could not reach the server. Check your connection.' } }
    },
    /** False means some changes are not saved to the database yet; call again with force to sign out and leave them on this device. */
    async signOut(force?: boolean): Promise<boolean> {
      const saved = await flush()
      if (!saved && !force) return false
      const access = session && session.access_token
      if (access) call('/auth/v1/logout', { method: 'POST', token: access }).catch(() => undefined)
      if (saved) {
        await forget()
        for (const key of [OWNER, KEYS, DIRTY]) await device.remove(key)
      }
      await keep(null)
      note('saved')
      tell()
      return true
    },
  }
}

export const SAVE_WORDS: Record<SaveState, string> = {
  saved: 'Your changes are saved to your account.',
  saving: 'Saving…',
  offline: 'Not saved to your account yet. It will try again after your next change.',
  'no-table': 'The database table is not set up yet, so changes stay on this device. The owner needs to run supabase/login.sql.',
  'too-big': 'One part of your data is too large to save to your account. It stays on this device.',
}
`

export const WEB_GATE_TSX = String.raw`import React, { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createCloud, SAVE_WORDS } from './core'
import { APP_NAME, LOCK, SUPABASE_URL, SUPABASE_KEY, PROVIDERS } from './config'
import './login.css'

// The app keeps saving to the browser exactly as before; this notes what it saves, so it can be copied to the person's account.
const store: any = window.localStorage
const target: any = typeof Storage !== 'undefined' && store instanceof Storage ? Storage.prototype : store
const rawGet = target.getItem
const rawSet = target.setItem
const rawRemove = target.removeItem
export const cloud = createCloud({
  get: async key => rawGet.call(store, key),
  set: async (key, value) => rawSet.call(store, key, value),
  remove: async key => rawRemove.call(store, key),
})
target.setItem = function (this: unknown, key: string, value: string) { rawSet.call(this, key, value); if (this === store) cloud.wrote(String(key)) }
target.removeItem = function (this: unknown, key: string) { rawRemove.call(this, key); if (this === store) cloud.wrote(String(key)) }
window.addEventListener('pagehide', () => { cloud.flush() })

const ACCOUNT = '#/my-account'
const go = (hash: string) => { window.location.hash = hash }

const PROVIDER_NAMES: Record<string, string> = { google: 'Google', apple: 'Apple', azure: 'Microsoft' }
let providerProblem = ''

function SignInForm() {
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(providerProblem ? { bad: true, text: providerProblem } : null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMessage(null)
    const res = creating ? await cloud.signUp(email, password) : await cloud.signIn(email, password)
    setBusy(false)
    if (!res.ok) setMessage({ bad: true, text: res.message })
    else if (res.confirm) { setCreating(false); setMessage({ bad: false, text: 'Check your email and confirm your address. Then come back and sign in.' }) }
  }
  return (
    <form className="wl-card" onSubmit={submit}>
      <h1>{creating ? 'Create your account' : 'Sign in'}</h1>
      <p className="wl-quiet">{APP_NAME}</p>
      <label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" required minLength={8} autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      {message ? <p role={message.bad ? 'alert' : 'status'} className={message.bad ? 'wl-bad' : 'wl-good'}>{message.text}</p> : null}
      <button type="submit" className="wl-primary" disabled={busy}>{busy ? 'One moment…' : creating ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="wl-link" onClick={() => { setCreating(!creating); setMessage(null) }}>{creating ? 'I already have an account' : 'Create an account'}</button>
      {PROVIDERS.map(p => (
        <button key={p} type="button" className="wl-other" onClick={async () => window.location.assign(await cloud.providerUrl(p, window.location.origin + window.location.pathname))}>Continue with {PROVIDER_NAMES[p] || p}</button>
      ))}
    </form>
  )
}

function Account() {
  const session = cloud.session()!
  const [unsaved, setUnsaved] = useState(false)
  const leave = async () => {
    const done = await cloud.signOut(unsaved)
    if (!done) setUnsaved(true)
    else go('#/')
  }
  return (
    <div className="wl-card">
      <h1>Your account</h1>
      <p>Signed in as <strong>{session.user.email}</strong></p>
      <p className="wl-quiet" role="status">{SAVE_WORDS[cloud.state()]}</p>
      {unsaved ? <p role="alert" className="wl-bad">Some changes are not saved to your account. Signing out leaves them on this device only.</p> : null}
      <button type="button" className="wl-primary" onClick={() => go(typeof LOCK === 'string' && LOCK !== 'all' ? LOCK : '#/')}>Back to the app</button>
      <button type="button" className="wl-link" onClick={leave}>{unsaved ? 'Sign out anyway' : 'Sign out'}</button>
    </div>
  )
}

export default function LoginGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [hash, setHash] = useState(window.location.hash)
  const [, redraw] = useState(0)
  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    const off = cloud.subscribe(() => redraw(n => n + 1))
    cloud.finishProvider(window.location.search)
      .then(done => {
        providerProblem = done.message
        if (done.handled) window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      })
      .catch(() => undefined)
      .then(() => cloud.start())
      .finally(() => setReady(true))
    return () => { window.removeEventListener('hashchange', onHash); off() }
  }, [])

  if (!ready) return <div className="wl" role="status"><p className="wl-quiet">Loading…</p></div>
  const session = cloud.session()
  // Lets the app skip its own pretend sign-up when someone is really signed in.
  ;(window as any).__WYBER_USER__ = session ? { email: session.user.email } : undefined
  // For screens of the app's own that call the database, such as an owner console. Public address and key only.
  ;(window as any).__WYBER_DB__ = session ? { url: SUPABASE_URL, key: SUPABASE_KEY, token: () => cloud.token() } : undefined
  const locked = LOCK === 'all' || (typeof LOCK === 'string' && hash.startsWith(LOCK))
  if (!session && (locked || hash === ACCOUNT)) {
    return <div className="wl">{locked ? null : <a className="wl-back" href="#/">Back</a>}<SignInForm /></div>
  }
  if (session && hash === ACCOUNT) return <div className="wl"><Account /></div>
  return (
    <>
      <Fragment key={session ? session.user.id : 'guest'}>{children}</Fragment>
      <button type="button" className="wl-float" onClick={() => go(ACCOUNT)}>{session ? 'Account' : 'Sign in'}</button>
    </>
  )
}
`

export const WEB_CSS = String.raw`.wl { position: fixed; inset: 0; z-index: 2147483000; overflow: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; background: #f6f7f9; color: #14161a; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
.wl-card { width: min(380px, 100%); display: flex; flex-direction: column; gap: 12px; padding: 28px; background: #fff; border: 1px solid #e3e6ea; border-radius: 14px; }
.wl-card h1 { margin: 0; font-size: 22px; line-height: 1.2; color: #14161a; }
.wl-card p { margin: 0; font-size: 14px; line-height: 1.5; }
.wl-card label { display: flex; flex-direction: column; gap: 5px; font-size: 13px; font-weight: 600; }
.wl-card input { font: inherit; font-size: 16px; padding: 10px 12px; border: 1px solid #c9ced6; border-radius: 8px; background: #fff; color: #14161a; }
.wl-primary { font: inherit; font-weight: 700; padding: 11px 14px; border: 0; border-radius: 8px; background: #14161a; color: #fff; cursor: pointer; }
.wl-primary:disabled { opacity: 0.6; cursor: default; }
.wl-link { font: inherit; font-size: 13px; background: none; border: 0; color: #3d4450; text-decoration: underline; cursor: pointer; padding: 4px; }
.wl-other { font: inherit; font-weight: 600; padding: 10px 14px; border: 1px solid #c9ced6; border-radius: 8px; background: #fff; color: #14161a; cursor: pointer; }
.wl-quiet { color: #5c6470; }
.wl-bad { color: #a11d1d; }
.wl-good { color: #11662f; }
.wl-back { position: absolute; top: 16px; left: 18px; color: #3d4450; font-size: 14px; }
.wl-float { position: fixed; left: 12px; bottom: 12px; z-index: 2147482000; font: 600 12px system-ui, sans-serif; padding: 7px 12px; border-radius: 999px; border: 1px solid #c9ced6; background: #fff; color: #14161a; cursor: pointer; }
`

export const NATIVE_GATE_TSX = String.raw`import React, { Fragment, useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createCloud, SAVE_WORDS } from './core'
import { APP_NAME } from './config'

// The app keeps saving to the phone exactly as before; this notes what it saves, so it can be copied to the person's account.
const storage: any = AsyncStorage
const rawGet = storage.getItem.bind(storage)
const rawSet = storage.setItem.bind(storage)
const rawRemove = storage.removeItem.bind(storage)
export const cloud = createCloud({ get: key => rawGet(key), set: (key, value) => rawSet(key, value), remove: key => rawRemove(key) })
storage.setItem = async (key: string, value: string) => { await rawSet(key, value); cloud.wrote(key) }
storage.removeItem = async (key: string) => { await rawRemove(key); cloud.wrote(key) }

const field = { borderWidth: 1, borderColor: '#c9ced6', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: '#14161a', backgroundColor: '#fff' } as const
const primary = { backgroundColor: '#14161a', borderRadius: 10, paddingVertical: 14, alignItems: 'center' } as const
const link = { alignItems: 'center', paddingVertical: 10 } as const

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#f6f7f9' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '700', color: '#14161a' }}>{title}</Text>
      {children}
    </ScrollView>
  )
}

function SignIn() {
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const submit = async () => {
    if (!email.includes('@') || password.length < 8) { setMessage('Enter your email and a password of at least 8 characters.'); return }
    setBusy(true); setMessage('')
    const res = creating ? await cloud.signUp(email, password) : await cloud.signIn(email, password)
    setBusy(false)
    if (!res.ok) setMessage(res.message)
    else if (res.confirm) { setCreating(false); setMessage('Check your email and confirm your address. Then come back and sign in.') }
  }
  return (
    <Page title={creating ? 'Create your account' : 'Sign in'}>
      <Text style={{ color: '#5c6470' }}>{APP_NAME}</Text>
      <TextInput accessibilityLabel="Email" placeholder="Email" placeholderTextColor="#8a929e" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} style={field} />
      <TextInput accessibilityLabel="Password" placeholder="Password" placeholderTextColor="#8a929e" secureTextEntry value={password} onChangeText={setPassword} style={field} />
      {message ? <Text accessibilityLiveRegion="polite" style={{ color: '#a11d1d' }}>{message}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={submit} style={primary}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>{busy ? 'One moment…' : creating ? 'Create account' : 'Sign in'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => { setCreating(!creating); setMessage('') }} style={link}>
        <Text style={{ color: '#3d4450', textDecorationLine: 'underline' }}>{creating ? 'I already have an account' : 'Create an account'}</Text>
      </Pressable>
    </Page>
  )
}

function Account({ close }: { close: () => void }) {
  const session = cloud.session()!
  const [unsaved, setUnsaved] = useState(false)
  return (
    <Page title="Your account">
      <Text style={{ color: '#14161a' }}>Signed in as {session.user.email}</Text>
      <Text style={{ color: '#5c6470' }}>{SAVE_WORDS[cloud.state()]}</Text>
      {unsaved ? <Text style={{ color: '#a11d1d' }}>Some changes are not saved to your account. Signing out leaves them on this phone only.</Text> : null}
      <Pressable accessibilityRole="button" onPress={close} style={primary}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Back to the app</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={async () => { if (!(await cloud.signOut(unsaved))) setUnsaved(true); else close() }} style={link}>
        <Text style={{ color: '#3d4450', textDecorationLine: 'underline' }}>{unsaved ? 'Sign out anyway' : 'Sign out'}</Text>
      </Pressable>
    </Page>
  )
}

export default function LoginGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [account, setAccount] = useState(false)
  const [, redraw] = useState(0)
  useEffect(() => {
    const off = cloud.subscribe(() => redraw(n => n + 1))
    const sub = AppState.addEventListener('change', next => { if (next !== 'active') cloud.flush() })
    cloud.start().finally(() => setReady(true))
    return () => { off(); sub.remove() }
  }, [])

  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f6f7f9' }}><ActivityIndicator /></View>
  const session = cloud.session()
  if (!session) return <SignIn />
  if (account) return <Account close={() => setAccount(false)} />
  return (
    <View style={{ flex: 1 }}>
      <Fragment key={session.user.id}>{children}</Fragment>
      <Pressable accessibilityRole="button" accessibilityLabel="Your account" onPress={() => setAccount(true)} style={{ position: 'absolute', right: 12, top: 44, backgroundColor: '#fff', borderColor: '#c9ced6', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
        <Text style={{ fontSize: 12, fontWeight: '600', color: '#14161a' }}>Account</Text>
      </Pressable>
    </View>
  )
}
`
