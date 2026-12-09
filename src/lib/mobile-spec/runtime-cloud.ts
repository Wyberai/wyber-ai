// The cloud half of a spec-driven phone app (written only when MOBILE_BACKEND is on): sign-in, cloud-saved data with offline sync, push tokens,
// links that open the right screen, and the integration client. The app stays local-first: every change is saved on the phone at once and
// sent to the cloud when there is a connection, so it works with no signal. RULES: String.raw templates, so NO backticks and NO ${ sequences
// inside them (use string concatenation). Nothing here puts a key in the app: integrations go through the gateway on the server.

export function renderCloudConfig(c: { api: string; projectId: string; scheme: string }): string {
  return `// Where this app's backend is. The project id is public (it only names the app); every call also needs the signed-in person's token.
export const CLOUD = {
  api: ${JSON.stringify(c.api)},
  projectId: ${JSON.stringify(c.projectId)},
  scheme: ${JSON.stringify(c.scheme)},
}
`
}

export const CLOUD_TS = String.raw`// Sign-in, cloud-saved data and offline sync. The phone keeps its own copy and works with no signal; changes go up and other devices' changes
// come down whenever there is a connection. A row changed on the phone and not yet sent is never overwritten by a pull.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { APP, type Row } from '../schema'
import { CLOUD } from './cloud-config'

export type Data = Record<string, Row[]>
export type Snap = Record<string, Record<string, string>>
export type Session = { token: string; email: string }
export type Change = { entity: string; id: string; data?: Record<string, unknown>; deleted?: boolean }
export type Pulled = { entity: string; id: string; data: Record<string, unknown> | null; deleted: boolean }
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'signed-out'

const SESSION_KEY = 'cloud-session:' + APP.id
const STATE_KEY = 'cloud-sync:' + APP.id

/** The same row always serialises the same way, so "changed since the last sync" is a plain string comparison. */
const stable = (r: Row): string => {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(r).sort()) if (k !== 'demo') out[k] = r[k]
  return JSON.stringify(out)
}

/** What changed on this phone since the last sync: rows added or edited, and rows that are gone. Sample (demo) rows never leave the phone. */
export function diffData(data: Data, snap: Snap): Change[] {
  const changes: Change[] = []
  for (const e of APP.entities) {
    const seen = new Set<string>()
    for (const r of data[e.id] || []) {
      if (r.demo) continue
      seen.add(r.id)
      if ((snap[e.id] || {})[r.id] !== stable(r)) changes.push({ entity: e.id, id: r.id, data: JSON.parse(stable(r)) })
    }
    for (const id of Object.keys(snap[e.id] || {})) if (!seen.has(id)) changes.push({ entity: e.id, id, deleted: true })
  }
  return changes
}

/** Records the sync as done for these changes. */
export function markSent(snap: Snap, data: Data, sent: Change[]): Snap {
  const next: Snap = {}
  for (const k of Object.keys(snap)) next[k] = { ...snap[k] }
  for (const c of sent) {
    next[c.entity] = next[c.entity] || {}
    if (c.deleted) delete next[c.entity][c.id]
    else { const row = (data[c.entity] || []).find(r => r.id === c.id); if (row) next[c.entity][c.id] = stable(row) }
  }
  return next
}

/** Brings other devices' changes in. A row edited here and not yet sent wins; everything else follows the cloud. */
export function applyPulled(data: Data, snap: Snap, pulled: Pulled[]): { data: Data; snap: Snap } {
  const out: Data = { ...data }
  let changed = false
  const next: Snap = {}
  for (const k of Object.keys(snap)) next[k] = { ...snap[k] }
  for (const p of pulled) {
    if (!APP.entities.some(e => e.id === p.entity)) continue
    const rows = out[p.entity] || []
    const mine = rows.find(r => r.id === p.id)
    // A row that was sent before and is now missing here was deleted on this phone and the delete has not gone up yet: that counts as an unsent change too.
    const known = (snap[p.entity] || {})[p.id]
    const dirty = mine ? known !== stable(mine) : known !== undefined && !p.deleted
    next[p.entity] = next[p.entity] || {}
    if (p.deleted) {
      if (dirty) continue
      if (mine) { out[p.entity] = rows.filter(r => r.id !== p.id); changed = true }
      delete next[p.entity][p.id]
    } else if (p.data) {
      if (dirty) continue
      const row = { ...p.data, id: p.id } as Row
      if (!mine || stable(mine) !== stable(row)) { out[p.entity] = mine ? rows.map(r => (r.id === p.id ? row : r)) : [row, ...rows]; changed = true }
      next[p.entity][p.id] = stable(row)
    }
  }
  return { data: changed ? out : data, snap: next }
}

type Reply = { ok: boolean; status: number; json: Record<string, unknown> }

async function call(action: string, body: Record<string, unknown>, token?: string): Promise<Reply> {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = ctl ? setTimeout(() => ctl.abort(), 20000) : null
  try {
    const res = await fetch(CLOUD.api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify({ ...body, action, projectId: CLOUD.projectId }),
      signal: ctl ? ctl.signal : undefined,
    })
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: res.ok && json.ok !== false, status: res.status, json }
  } catch {
    return { ok: false, status: 0, json: { error: 'No connection.' } }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY)
    const s = raw ? (JSON.parse(raw) as Session) : null
    return s && s.token ? s : null
  } catch { return null }
}
const saveSession = (s: Session) => AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s)).catch(() => undefined)

type State = { cursor: string | null; snap: Snap }
async function loadState(): Promise<State> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY)
    const s = raw ? (JSON.parse(raw) as State) : null
    return s && s.snap ? s : { cursor: null, snap: {} }
  } catch { return { cursor: null, snap: {} } }
}
const saveState = (s: State) => AsyncStorage.setItem(STATE_KEY, JSON.stringify(s)).catch(() => undefined)

export async function signIn(mode: 'signin' | 'signup', email: string, password: string): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  const r = await call(mode, { email: email.trim(), password })
  if (!r.ok || typeof r.json.token !== 'string') return { ok: false, error: r.status === 0 ? 'No connection. Check the internet and try again.' : String(r.json.error || 'Could not sign in.') }
  const session = { token: r.json.token as string, email: String((r.json.user as { email?: string } | undefined)?.email || email.trim()) }
  await saveSession(session)
  await AsyncStorage.removeItem(STATE_KEY).catch(() => undefined)
  return { ok: true, session }
}

/** Forgets the sign-in and the sync record on this phone. The caller clears the saved records too, so the next person starts clean. */
export async function signOut(): Promise<void> {
  await AsyncStorage.removeItem(SESSION_KEY).catch(() => undefined)
  await AsyncStorage.removeItem(STATE_KEY).catch(() => undefined)
}

export async function deleteAccount(): Promise<boolean> {
  const s = await loadSession()
  if (!s) return false
  const r = await call('delete-account', {}, s.token)
  if (r.ok) await signOut()
  return r.ok
}

/** One round of sync: pull what changed elsewhere, merge it in, then send what changed here. read/write give access to the live records. */
export async function runSync(read: () => Data, write: (data: Data) => void): Promise<SyncStatus> {
  const session = await loadSession()
  if (!session) return 'signed-out'
  let state = await loadState()
  let cursor = state.cursor
  for (let guard = 0; guard < 50; guard++) {
    const r = await call('pull', { since: cursor }, session.token)
    if (r.status === 401) { await signOut(); return 'signed-out' }
    if (!r.ok) return 'offline'
    const merged = applyPulled(read(), state.snap, (r.json.records as Pulled[]) || [])
    if (merged.data !== read()) write(merged.data)
    state = { cursor: typeof r.json.cursor === 'string' ? r.json.cursor : cursor, snap: merged.snap }
    cursor = state.cursor
    if (!r.json.more) break
  }
  await saveState(state)
  const changes = diffData(read(), state.snap)
  for (let i = 0; i < changes.length; i += 100) {
    const part = changes.slice(i, i + 100)
    const r = await call('push', { changes: part }, session.token)
    if (r.status === 401) { await signOut(); return 'signed-out' }
    if (!r.ok) { await saveState(state); return 'offline' }
    state = { cursor: state.cursor, snap: markSent(state.snap, read(), part) }
  }
  await saveState(state)
  return 'synced'
}

/** Registers this phone for notifications (called after sign-in). */
export async function sendPushToken(token: string, platform: string): Promise<void> {
  const s = await loadSession()
  if (s) await call('register-push', { token, platform }, s.token)
}

/** Calls a service the app's owner connected (an AI, an email service, any API). The key stays on the server. */
export async function callService(service: string, input: Record<string, unknown>): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  const s = await loadSession()
  if (!s) return { ok: false, error: 'Sign in first.' }
  const r = await call('call', { service, input }, s.token)
  return { ...r.json, ok: r.ok }
}
`

export const SIGNIN_TSX = String.raw`// Sign in or create an account. The records are saved to the account, so they follow the person to a new phone.
import { useState } from 'react'
import { Text, View } from 'react-native'
import { APP } from '../schema'
import { theme, type as T, space as S, serifFamily } from '../theme'
import { Button, Notice, Screen, TextField } from '../components/ui'

export default function SignIn({ onSubmit }: { onSubmit: (mode: 'signin' | 'signup', email: string, password: string) => Promise<string | null> }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    const problem = await onSubmit(mode, email, password)
    if (problem) { setError(problem); setBusy(false) }
  }
  return (
    <Screen>
      <View style={{ paddingTop: S.xxl, paddingBottom: S.xl }}>
        <Text accessibilityRole="header" style={[T.title, { color: theme.text, fontFamily: serifFamily }]}>{APP.name}</Text>
        <Text style={[T.body, { color: theme.textSecondary, marginTop: S.sm }]}>{mode === 'signin' ? 'Sign in to see your records on this phone.' : 'Create an account. Your records are saved to it, so they come with you to a new phone.'}</Text>
      </View>
      <TextField label="Email" value={email} onChangeText={setEmail} />
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry helper={mode === 'signup' ? 'At least 8 characters.' : undefined} />
      {error ? <View style={{ marginBottom: S.md }}><Notice tone="danger" text={error} /></View> : null}
      <Button label={busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : 'Create account'} full disabled={busy || !email.trim() || !password} onPress={go} />
      <View style={{ height: S.md }} />
      <Button label={mode === 'signin' ? 'New here? Create an account' : 'I already have an account'} variant="ghost" full onPress={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(null) }} />
    </Screen>
  )
}
`

export const PUSH_TS = String.raw`// Notifications and links. Push needs a real phone (it does nothing on the web version or in a simulator); a failure here never stops the app.
import { Linking, Platform } from 'react-native'
import { CLOUD } from './cloud-config'
import { sendPushToken } from './cloud'

/** Asks permission and sends this phone's push token to the backend. Returns true when the phone is registered. */
export async function registerForPush(): Promise<boolean> {
  if (Platform.OS === 'web') return false
  try {
    // @ts-ignore the package is added by the build; the web preview stubs it
    const N: any = await import('expo-notifications')
    if (!N || typeof N.getPermissionsAsync !== 'function') return false
    let status = (await N.getPermissionsAsync()).status
    if (status !== 'granted') status = (await N.requestPermissionsAsync()).status
    if (status !== 'granted') return false
    const t = await N.getExpoPushTokenAsync()
    const token = typeof t?.data === 'string' ? t.data : ''
    if (!token) return false
    await sendPushToken(token, Platform.OS)
    return true
  } catch { return false }
}

/** Opens the screen a notification names ("url" in its data), through the same link handling as a tapped link. */
export async function onNotificationTap(handler: (url: string) => void): Promise<() => void> {
  if (Platform.OS === 'web') return () => undefined
  try {
    // @ts-ignore the package is added by the build; the web preview stubs it
    const N: any = await import('expo-notifications')
    const sub = N?.addNotificationResponseReceivedListener?.((r: any) => { const url = r?.notification?.request?.content?.data?.url; if (typeof url === 'string') handler(url) })
    return () => { try { sub?.remove?.() } catch { /* nothing to undo */ } }
  } catch { return () => undefined }
}

export type LinkTarget = { kind: 'detail'; entity: string; id: string } | { kind: 'list'; entity: string } | { kind: 'form'; entity: string } | { kind: 'settings' } | { kind: 'home' }

/** myapp://bills/abc123 opens that record, myapp://bills the list, myapp://bills/new the add form, myapp://settings Settings. */
export function parseLink(url: string, entities: string[]): LinkTarget | null {
  const m = new RegExp('^' + CLOUD.scheme + ':\\/\\/+([^?#]*)').exec(url)
  if (!m) return null
  const parts = m[1].split('/').filter(Boolean)
  if (!parts.length) return { kind: 'home' }
  if (parts[0] === 'settings') return { kind: 'settings' }
  if (!entities.includes(parts[0])) return null
  if (parts.length === 1) return { kind: 'list', entity: parts[0] }
  if (parts[1] === 'new') return { kind: 'form', entity: parts[0] }
  return { kind: 'detail', entity: parts[0], id: parts[1] }
}

/** Calls the handler for the link that opened the app and for links that arrive while it is open. */
export function watchLinks(handler: (url: string) => void): () => void {
  Linking.getInitialURL().then(u => { if (u) handler(u) }).catch(() => undefined)
  const sub = Linking.addEventListener('url', e => handler(e.url))
  return () => sub.remove()
}
`
