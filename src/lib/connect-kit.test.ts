// @vitest-environment node
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { CONNECT_SOURCE } from './connect-kit'

/** Runs the function's own source with a stand-in for its platform, Google and the database. */
function load() {
  const env: Record<string, string> = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service', CONNECT_SECRET: 'sixteen-characters!', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', APP_URL: 'https://app.example' }
  const saved: Record<string, string> = {}
  let handle!: (r: Request) => Promise<Response>
  const fetch = async (url: string, init: RequestInit = {}) => {
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status })
    if (url.endsWith('/auth/v1/user')) { const who = (init.headers as Record<string, string>).Authorization.slice(7); return who === 'ann' || who === 'bob' ? json({ id: who }) : json({}, 401) }
    if (url.includes('oauth2.googleapis.com')) return json({ refresh_token: 'r', access_token: 'a' })
    if (url.includes('/rest/v1/')) { if (init.method === 'POST') saved.row = String(init.body); return json(saved.row ? [{ refresh_token: 'r' }] : []) }
    return json({ items: [{ summary: 'Haircut', start: { dateTime: 'T1' }, end: { dateTime: 'T2' } }] })
  }
  const code = ts.transpileModule(CONNECT_SOURCE, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('Deno', 'fetch', code)({ env: { get: (n: string) => env[n] }, serve: (h: typeof handle) => { handle = h } }, fetch)
  const post = (action: string, who = 'ann', more: object = {}) => handle(new Request('https://x/f', { method: 'POST', headers: { authorization: 'Bearer ' + who }, body: JSON.stringify({ action, ...more }) })).then(r => r.json())
  return { post, saved }
}

describe('each app user connecting their own calendar', () => {
  it('connects only the person who started, then lists their events', async () => {
    const { post, saved } = load()
    expect(await post('events', 'nobody')).toEqual({ error: 'Sign in first.' })
    const state = new URL((await post('start')).url).searchParams.get('state')!
    expect((await post('finish', 'bob', { code: 'c', state })).error).toContain('does not belong')
    expect((await post('finish', 'bob', { code: 'c', state: state.replace(/^ann/, 'bob') })).error).toContain('does not belong')
    expect(saved.row).toBeUndefined()
    expect(await post('finish', 'ann', { code: 'c', state })).toEqual({ connected: true })
    expect(saved.row).toContain('"user_id":"ann"')
    expect((await post('events')).events).toEqual([{ title: 'Haircut', start: 'T1', end: 'T2' }])
  })
})
