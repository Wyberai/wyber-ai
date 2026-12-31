// Lets each person who uses a customer's app connect their own Google Calendar (read only). The code below runs as a server
// function in the owner's own database, with the owner's own Google client. Tokens are kept in a table no browser can read,
// and are never sent to the app's screens. Off unless NEXT_PUBLIC_USER_CONNECTIONS=on.

export const CONNECT_SLUG = 'connect-google'

export const CONNECT_SQL = `create table if not exists public.app_user_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  created_at timestamptz not null default now()
);
alter table public.app_user_connections enable row level security;
revoke all on public.app_user_connections from anon, authenticated;`

export const CONNECT_SOURCE = String.raw`// Each signed-in person connects their own Google Calendar. Installed by WyberAi.
const env = (name: string) => Deno.env.get(name) || ''
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function sign(text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('CONNECT_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))).map(b => b.toString(16).padStart(2, '0')).join('')
}

async function signedIn(req: Request): Promise<string> {
  const res = await fetch(env('SUPABASE_URL') + '/auth/v1/user', { headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: req.headers.get('authorization') || '' } })
  return res.ok ? (await res.json()).id || '' : ''
}

const rows = (query: string, init: RequestInit = {}) => fetch(env('SUPABASE_URL') + '/rest/v1/app_user_connections' + query, {
  ...init, headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: 'Bearer ' + env('SUPABASE_SERVICE_ROLE_KEY'), 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
})

const google = (fields: Record<string, string>) => fetch('https://oauth2.googleapis.com/token', {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), ...fields }).toString(),
})

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (env('CONNECT_SECRET').length < 16 || !env('GOOGLE_CLIENT_ID') || !env('APP_URL')) return say({ error: 'This is not set up yet.' }, 503)
  const user = await signedIn(req)
  if (!user) return say({ error: 'Sign in first.' }, 401)
  const body = await req.json().catch(() => ({}))
  const action = body.action
  if (action === 'start') {
    const state = user + '.' + (Date.now() + 600000)
    const query = new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), redirect_uri: env('APP_URL'), response_type: 'code', access_type: 'offline', prompt: 'consent', scope: 'https://www.googleapis.com/auth/calendar.events.readonly', state: state + '.' + await sign(state) })
    return say({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + query })
  }
  // Google sends the person back to the app, and the app finishes while they are signed in. A link started by one person and
  // approved by another therefore connects nothing.
  if (action === 'finish') {
    const [owner, until, mac] = String(body.state || '').split('.')
    if (owner !== user || !(Number(until) > Date.now()) || mac !== await sign(owner + '.' + until)) return say({ error: 'That link does not belong to you or has expired. Connect again.' }, 400)
    const res = await google({ grant_type: 'authorization_code', code: String(body.code || ''), redirect_uri: env('APP_URL') })
    const data = res.ok ? await res.json() : {}
    if (!data.refresh_token) return say({ error: 'Google did not complete it. Connect again.' }, 502)
    const saved = await rows('?on_conflict=user_id', { method: 'POST', body: JSON.stringify({ user_id: user, refresh_token: data.refresh_token }) })
    return saved.ok ? say({ connected: true }) : say({ error: 'It could not be saved.' }, 500)
  }
  const mine = '?user_id=eq.' + encodeURIComponent(user)
  if (action === 'disconnect') return say({ done: (await rows(mine, { method: 'DELETE' })).ok })
  if (action === 'events') {
    const found = await rows(mine + '&select=refresh_token')
    const token = found.ok ? (await found.json())[0]?.refresh_token : ''
    if (!token) return say({ connected: false, events: [] })
    const fresh = await google({ grant_type: 'refresh_token', refresh_token: token })
    const access = fresh.ok ? (await fresh.json()).access_token : ''
    if (!access) return say({ connected: false, events: [] })
    const list = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?' + new URLSearchParams({ maxResults: '10', singleEvents: 'true', orderBy: 'startTime', timeMin: new Date().toISOString() }), { headers: { Authorization: 'Bearer ' + access } })
    const items = list.ok ? (await list.json()).items || [] : []
    return say({ connected: true, events: items.map((e: any) => ({ title: e.summary || '', start: e.start?.dateTime || e.start?.date || '', end: e.end?.dateTime || e.end?.date || '' })) })
  }
  return say({ error: 'Unknown action.' }, 400)
}

Deno.serve(handle)
`
