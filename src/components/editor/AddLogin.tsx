'use client'
// "Add login and database": one button once the database is connected. The screens are fixed and tested (lib/login-kit), so no AI and no credits.
import { useCallback, useEffect, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { isPhoneProject } from '@/lib/is-phone-project'
import { hasLogin, ownSignIn } from '@/lib/login-kit/install'
import { LOGIN_DIR } from '@/lib/login-kit/gate'
import { extrasIn, type Extras } from '@/lib/login-kit/extras'
import { LOGIN_SQL } from '@/lib/login-kit/schema'
import { supabaseRestHeaders } from '@/lib/supabase/keys'

type Connection = { url: string; key: string }
type Table = 'unknown' | 'ready' | 'missing'

const card = { padding: 14, borderRadius: 10, border: '1px solid rgba(62,207,142,0.3)', background: 'rgba(62,207,142,0.06)', marginBottom: 14, fontSize: 13, color: 'var(--app-text-2)', lineHeight: 1.55 } as const
const primary = (on: boolean) => ({ width: '100%', padding: '10px 14px', borderRadius: 8, border: 'none', background: '#3ecf8e', color: '#06281c', fontSize: 14, fontWeight: 700, cursor: on ? 'pointer' : 'not-allowed', opacity: on ? 1 : 0.6 }) as const
const quiet = { padding: '7px 12px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)', background: 'none', color: 'var(--app-text-2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' } as const

export function AddLogin({ projectId }: { projectId: string }) {
  const files = useEditorStore(s => s.files)
  const project = useEditorStore(s => s.project)
  const building = useEditorStore(s => s.isGenerating)
  const [connection, setConnection] = useState<Connection | null | undefined>(undefined)
  const [mode, setMode] = useState<'auto' | 'all' | 'button'>('auto')
  const [busy, setBusy] = useState(false)
  const [table, setTable] = useState<Table>('unknown')
  const [done, setDone] = useState('')
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  const [providers, setProviders] = useState<string[]>([])
  const [picked, setExtras] = useState<Extras | null>(null)
  const offerExtras = process.env.NEXT_PUBLIC_LOGIN_EXTRAS === 'on'
  const offerProviders = process.env.NEXT_PUBLIC_LOGIN_PROVIDERS === 'on'
  // Shows what the app already has, so changing one does not silently drop the others.
  const config = (files as Record<string, unknown>)[LOGIN_DIR + 'config.ts']
  const extras: Extras = picked ?? extrasIn(typeof config === 'string' ? config : String((config as { content?: unknown } | undefined)?.content ?? ''))
  const present = hasLogin(files as never)
  const own = ownSignIn(files as never)
  const phone = isPhoneProject(project, files as never)

  const readConnection = useCallback(async () => {
    try {
      const data = await (await fetch(`/api/connectors?projectId=${encodeURIComponent(projectId)}`)).json()
      const row = (data.connectors as { service: string; api_key: string | null; config: { url?: string } }[] | undefined)?.find(c => c.service === 'supabase')
      setConnection(row?.api_key && row.config?.url ? { url: row.config.url.replace(/\/$/, ''), key: row.api_key } : null)
    } catch { setConnection(null) }
  }, [projectId])

  useEffect(() => {
    readConnection()
    window.addEventListener('wyber-connectors-changed', readConnection)
    return () => window.removeEventListener('wyber-connectors-changed', readConnection)
  }, [readConnection])

  // Asks the owner's database whether the table is there. A visitor key is refused on an existing table, which still means it exists.
  const checkTable = useCallback(async (c: Connection) => {
    try {
      const res = await fetch(`${c.url}/rest/v1/wyber_saved_data?select=key&limit=1`, { headers: supabaseRestHeaders(c.key) })
      setTable(res.status === 404 ? 'missing' : res.ok || res.status === 401 || res.status === 403 ? 'ready' : 'unknown')
    } catch { setTable('unknown') }
  }, [])

  useEffect(() => { if (connection && present) checkTable(connection) }, [connection, present, checkTable])

  const run = async (action: 'add' | 'remove') => {
    setBusy(true); setDone(''); setProblem('')
    try {
      const res = await fetch('/api/projects/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, action, mode, ...(providers.length ? { providers } : {}), ...(picked ? { extras: picked } : {}) }) })
      const data = await res.json()
      if (!res.ok) { setProblem(data.error || 'That did not work. Nothing was changed.'); return }
      const store = useEditorStore.getState()
      store.pushCheckpoint(action === 'add' ? 'Before adding login' : 'Before removing login')
      const next: Record<string, unknown> = { ...store.files }
      for (const path of data.deleted as string[]) delete next[path]
      for (const [path, content] of Object.entries(data.written as Record<string, string>)) next[path] = { path, content, language: path.endsWith('.css') ? 'css' : path.endsWith('.json') ? 'json' : 'typescript' }
      store.setFiles(next as never)
      if (action === 'remove') { setDone('Login removed. Data already in your database stays there.'); return }
      if (data.table === 'created') setTable('ready')
      else if (connection) await checkTable(connection)
      setDone(data.phone ? 'Added. The app now opens on a sign-in screen. Rebuild or republish it to update installed copies.'
        : data.lock === 'all' ? 'Added. Your app now opens on a sign-in screen. Publish to put it online.'
        : data.lock ? 'Added. Your website stays open; the product asks people to sign in. Publish to put it online.'
        : 'Added. Visitors see your site as before, with a Sign in button. Publish to put it online.')
    } catch { setProblem('That did not work. Check your connection and try again.') }
    finally { setBusy(false) }
  }

  const ref = connection ? /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(connection.url)?.[1] : undefined
  const off = busy || building

  // The app signs people in by itself and the added login is not in use: there is nothing to add.
  if (own && !present) return (
    <div style={card}>
      <strong style={{ color: 'var(--app-text)', fontSize: 14 }}>Your app has its own sign-in</strong>
      <p style={{ margin: '4px 0 0' }}>People sign up and sign in with the screens your app already has, so there is nothing to add here.</p>
      {done && <p role="status" style={{ margin: '8px 0 0', color: 'var(--app-ok)' }}>{done}</p>}
    </div>
  )

  return (
    <div style={card}>
      <strong style={{ color: 'var(--app-text)', fontSize: 14 }}>{present ? 'Login and database are in your app' : 'Add login and database'}</strong>
      <p style={{ margin: '4px 0 10px' }}>
        Sign up, sign in and sign out, with each person&apos;s data saved in your own database and available on their other devices. No credits.
      </p>
      {connection === undefined ? <p role="status">Checking your database…</p> : connection === null ? (
        <button type="button" style={primary(true)} onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-supabase'))}>Step 1: connect your database</button>
      ) : (<>
        {present && own && (
          <p role="alert" style={{ margin: '0 0 10px', color: 'var(--app-warn)' }}>Your app also has its own sign-in, so people are asked to sign in twice. Press Remove it to keep just one.</p>
        )}
        {!present && !phone && (
          <label style={{ display: 'block', marginBottom: 10 }}>Who has to sign in?
            <select value={mode} onChange={e => setMode(e.target.value as typeof mode)} style={{ display: 'block', width: '100%', marginTop: 4, padding: '7px 8px', borderRadius: 8, background: 'var(--app-raised)', color: 'var(--app-text)', border: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)', fontSize: 13 }}>
              <option value="auto">Choose for me</option>
              <option value="all">Everyone, before the app opens</option>
              <option value="button">Nobody has to: offer a Sign in button</option>
            </select>
          </label>
        )}
        {offerProviders && !phone && (
          <fieldset style={{ border: 'none', padding: 0, margin: '0 0 10px' }}>
            <legend>Also offer sign-in with</legend>
            {([['google', 'Google'], ['apple', 'Apple'], ['azure', 'Microsoft']] as const).map(([id, label]) => (
              <label key={id} style={{ marginRight: 12 }}>
                <input type="checkbox" checked={providers.includes(id)} onChange={e => setProviders(p => e.target.checked ? [...p, id] : p.filter(x => x !== id))} /> {label}
              </label>
            ))}
            <p style={{ margin: '4px 0 0', fontSize: 12 }}>Switch each one on in your database&apos;s Authentication settings first, and add your published address there.</p>
          </fieldset>
        )}
        {offerExtras && !phone && (
          <fieldset style={{ border: 'none', padding: 0, margin: '0 0 10px' }}>
            <legend>More ways in, and protection</legend>
            <label style={{ marginRight: 12 }}><input type="checkbox" checked={!!extras.phone} onChange={e => setExtras({ ...extras, phone: e.target.checked })} /> Code by text message</label>
            <label><input type="checkbox" checked={!!extras.sso} onChange={e => setExtras({ ...extras, sso: e.target.checked })} /> Company sign-on</label>
            <label style={{ display: 'block', marginTop: 6 }}>Robot check: Cloudflare Turnstile site key (optional)
              <input value={extras.captchaKey ?? ''} onChange={e => setExtras({ ...extras, captchaKey: e.target.value.trim() })} style={{ display: 'block', width: '100%', boxSizing: 'border-box' }} />
            </label>
            <p style={{ margin: '4px 0 0', fontSize: 12 }}>Set each up in your database&apos;s Authentication settings first. Texts are billed by your own SMS provider; company sign-on needs a paid Supabase plan; the robot check&apos;s secret key goes under Attack Protection there.</p>
          </fieldset>
        )}
        {!present
          ? <button type="button" style={primary(!off)} disabled={off} onClick={() => run('add')}>{busy ? 'Adding…' : 'Add login to my app'}</button>
          : <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {!own && <button type="button" style={quiet} disabled={off} onClick={() => run('add')}>{busy ? 'Working…' : 'Update it'}</button>}
              <button type="button" style={quiet} disabled={off} onClick={() => run('remove')}>Remove it</button>
            </div>}
        {present && table === 'missing' && (
          <div style={{ marginTop: 10, padding: 10, borderRadius: 8, border: '1px solid rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.08)' }}>
            <strong style={{ color: 'var(--app-warn)' }}>One step left: make the table</strong>
            <p style={{ margin: '4px 0 8px' }}>Copy the code, paste it in your database&apos;s SQL editor and press Run. Until then, data stays on each device.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" style={quiet} onClick={async () => { try { await navigator.clipboard.writeText(LOGIN_SQL); setCopied(true) } catch { setProblem('Copy did not work. The code is in supabase/login.sql in your project.') } }}>{copied ? 'Copied' : 'Copy the code'}</button>
              {ref && <a style={quiet} href={`https://supabase.com/dashboard/project/${ref}/sql/new`} target="_blank" rel="noopener noreferrer">Open the SQL editor</a>}
              <button type="button" style={quiet} onClick={() => connection && checkTable(connection)}>I ran it: check</button>
            </div>
          </div>
        )}
        {present && table === 'ready' && <p role="status" style={{ margin: '8px 0 0', color: 'var(--app-ok)' }}>Database table is ready.</p>}
      </>)}
      {building && <p style={{ margin: '8px 0 0', color: '#9a9aae' }}>Wait for the current build to finish.</p>}
      {done && <p role="status" style={{ margin: '8px 0 0', color: 'var(--app-ok)' }}>{done}</p>}
      {problem && <p role="alert" style={{ margin: '8px 0 0', color: 'var(--app-bad)' }}>{problem}</p>}
    </div>
  )
}
