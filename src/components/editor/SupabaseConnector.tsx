'use client'
import { useState, useEffect } from 'react'
import { useViewMode } from '@/lib/view-mode'
import { PLAIN_DATA_INTRO, PLAIN_DATA_WORDS } from '@/lib/plain-words'
import { useEditorStore } from '@/store/editor'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CONNECTORS_STRINGS } from '@/lib/i18n/dict/editor-connectors'
import { COMMON_STRINGS } from '@/lib/i18n/dict/common'
import { supabaseRestHeaders } from '@/lib/supabase/keys'
import { BookingBackendSetup } from './BookingBackendSetup'
import { AddLogin } from './AddLogin'
import { hasSignIn } from '@/lib/has-sign-in'
import { SetupGuide } from './SetupGuide'
import { ExitReturn } from './ExitReturn'
import { explainFor } from '@/lib/day100/explain'

interface Connector {
  service: string
  config: { url?: string; project_id?: string }
  connected_at: string
}

export function SupabaseConnector({ onClose }: { onClose: () => void }) {
  const { project, files } = useEditorStore()
  // Once the app has sign-in, offering to wire it again only spends credits and replaces what works.
  const signedIn = hasSignIn(files as Record<string, { content?: string }>)
  const { developer } = useViewMode()
  const words = useT(EDITOR_CONNECTORS_STRINGS)
  // General view has its own plain words for this window.
  const t = (key: Parameters<typeof words>[0]) => (!developer && PLAIN_DATA_WORDS[key as string]) || words(key)
  const tc = useT(COMMON_STRINGS)
  const [url, setUrl] = useState('')
  const [anonKey, setAnonKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [connected, setConnected] = useState<Connector | null>(null)
  const [error, setError] = useState('')

  // ── OAuth "Connect" flow ──────────────────────────────────────────────
  interface SbProject { id: string; name: string; organization_id: string; region: string }
  interface SbOrg { id: string; name: string }
  const [picker, setPicker] = useState(false)
  const [projects, setProjects] = useState<SbProject[]>([])
  const [orgs, setOrgs] = useState<SbOrg[]>([])
  const [pickerBusy, setPickerBusy] = useState(false)

  useEffect(() => {
    if (!project?.id) return
    fetch(`/api/connectors?projectId=${project.id}`)
      .then(r => r.json())
      .then(d => {
        const sb = d.connectors?.find((c: Connector) => c.service === 'supabase')
        if (sb) setConnected(sb)
      })
    // Returned from Supabase OAuth consent via a same-tab fallback (popup
    // blocked) → open the project picker.
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('supabase') === 'pick') {
      openPicker()
    }
  }, [project?.id])

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  // Normal case: the OAuth callback runs in the popup and posts the result
  // back here, so this tab (and its chat history) never navigates away.
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.type !== 'wyber:supabase-oauth-result') return
      if (e.data.success) openPicker()
      else setError(e.data.error || t('supabaseConnectionFailedRetry'))
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  const oauthConnect = () => {
    const startUrl = `/api/connectors/supabase/start?projectId=${project?.id}`
    const popup = window.open(startUrl, 'supabase_oauth', 'width=520,height=680,scrollbars=yes,resizable=yes')
    // Popup blocked — fall back to a same-tab redirect so the flow still works.
    if (!popup) window.location.href = startUrl
  }

  async function openPicker() {
    setPicker(true); setPickerBusy(true); setError('')
    try {
      const r = await fetch(`/api/connectors/supabase/projects?projectId=${project?.id}`)
      const d = await r.json()
      if (!r.ok) { setError(d.error || t('couldNotLoadProjects')); return }
      setProjects(d.projects || []); setOrgs(d.orgs || [])
    } catch { setError(t('couldNotLoadProjects')) }
    finally { setPickerBusy(false) }
  }

  async function linkExisting(ref: string) {
    setPickerBusy(true); setError('')
    try {
      const r = await fetch('/api/connectors/supabase/projects', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project?.id, action: 'link', ref }),
      })
      const d = await r.json()
      if (!r.ok) { setError(d.error || t('couldNotLinkProject')); return }
      setConnected({ service: 'supabase', config: { url: d.url }, connected_at: new Date().toISOString() })
      window.dispatchEvent(new CustomEvent('wyber-connectors-changed'))
      setPicker(false)
    } catch { setError(t('couldNotLinkProject')) }
    finally { setPickerBusy(false) }
  }

  async function createNew() {
    // Default to the app's name so the project is identifiable in the user's
    // Supabase dashboard instead of another generic "My App".
    const name = window.prompt(t('namePromptForNewProject'), project?.name || '')
    if (!name) return
    const dbPass = window.prompt(t('dbPasswordPrompt'))
    if (!dbPass) return
    const orgId = orgs[0]?.id
    if (!orgId) { setError(t('noSupabaseOrgFound')); return }
    setPickerBusy(true); setError('')
    try {
      const r = await fetch('/api/connectors/supabase/projects', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project?.id, action: 'create', orgId, name, dbPass }),
      })
      const d = await r.json()
      if (!r.ok) { setError(d.error || t('couldNotCreateProject')); return }
      setConnected({ service: 'supabase', config: { url: d.url }, connected_at: new Date().toISOString() })
      window.dispatchEvent(new CustomEvent('wyber-connectors-changed'))
      setPicker(false)
    } catch { setError(t('couldNotCreateProject')) }
    finally { setPickerBusy(false) }
  }

  const connect = async () => {
    if (!url.trim() || !anonKey.trim()) { setError(t('bothFieldsRequired')); return }
    if (!url.startsWith('https://')) { setError(t('urlMustStartHttps')); return }
    setSaving(true); setError('')
    try {
      // Validate the credentials work
      const test = await fetch(`${url}/rest/v1/`, {
        headers: supabaseRestHeaders(anonKey)
      })
      if (!test.ok && test.status !== 200 && test.status !== 401) {
        setError(t('couldNotConnectCheckCreds'))
        return
      }
      const res = await fetch('/api/connectors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project?.id,
          service: 'supabase',
          apiKey: anonKey,
          config: { url: url.trim(), project_id: url.split('.')[0].replace('https://', '') }
        })
      })
      if (res.ok) {
        setConnected({ service: 'supabase', config: { url: url.trim() }, connected_at: new Date().toISOString() })
        window.dispatchEvent(new CustomEvent('wyber-connectors-changed'))
      } else {
        setError(t('failedToSaveConnection'))
      }
    } catch {
      setError(t('connectionFailedCheckCreds'))
    } finally { setSaving(false) }
  }

  const disconnect = async () => {
    await fetch('/api/connectors', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: project?.id, service: 'supabase' })
    })
    setConnected(null); setUrl(''); setAnonKey('')
    window.dispatchEvent(new CustomEvent('wyber-connectors-changed'))
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' }}>
      <div style={{ background: 'var(--app-surface)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16, padding: 28, width: 'min(480px, calc(100vw - 24px))', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', boxShadow: '0 24px 48px rgba(0,0,0,0.5)' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(62,207,142,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>⚡</div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--app-text)' }}>{t('connectSupabaseModalTitle')}</div>
            <div style={{ fontSize: 12, color: 'var(--app-text-3)' }}>{t('connectSupabaseModalSubtitle')}</div>
          </div>
          <button onClick={onClose} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--app-text-3)', cursor: 'pointer', fontSize: 18 }}>×</button>
        </div>

        {explainFor('supabase') && <div style={{ fontSize: 12.5, color: 'var(--app-text-3)', lineHeight: 1.5, marginBottom: 16 }}>{explainFor('supabase')!.for} <span style={{ opacity: 0.85 }}>{explainFor('supabase')!.when}</span></div>}
        {connected ? (
          <div>
            <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ color: 'var(--app-ok)', fontSize: 14 }}>✓</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--app-ok)' }}>{t('supabaseConnectedLabel')}</span>
              </div>
              {developer && <div style={{ fontSize: 12, color: 'var(--app-text-3)', fontFamily: 'monospace' }}>{connected.config?.url}</div>}
              {project?.id && <a href={`/api/connectors/supabase/backup?projectId=${encodeURIComponent(project.id)}`} download style={{ display: 'inline-block', marginTop: 8, fontSize: 12, color: 'var(--app-ok)' }}>Download a copy of my data</a>}
            </div>
            {project?.id && <ExitReturn projectId={project.id} projectName={String(project.name ?? '')} />}
            {project?.id && <AddLogin projectId={project.id} />}
            {signedIn && project?.id && <SetupGuide projectId={project.id} />}
            {!signedIn && <><div style={{ fontSize: 12, color: 'var(--app-text-3)', marginBottom: 12 }}>
              {t('connectedExplainer')}
            </div>
            <button
              onClick={() => {
                window.dispatchEvent(new CustomEvent('wyber:chat-prompt', {
                  detail: 'Wire the entire app to my connected Supabase project: replace all mock/local state with real Supabase reads and writes, add signup/login if missing, and include the schema SQL block at the end so my tables are created.',
                }))
                onClose()
              }}
              style={{ width: '100%', padding: '9px 0', borderRadius: 8, border: '1px solid rgba(62,207,142,0.4)', background: 'transparent', color: '#3ecf8e', fontSize: 13, fontWeight: 600, cursor: 'pointer', marginBottom: 10 }}>
              {t('wireAppNowBtn')}
            </button></>}
            {developer && project?.id && <BookingBackendSetup projectId={project.id} />}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={disconnect} style={{ flex: 1, padding: '9px 0', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.08)', color: 'var(--app-bad)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                {t('disconnect')}
              </button>
              <button onClick={onClose} style={{ flex: 2, padding: '9px 0', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background: 'transparent', color: 'var(--app-text-3)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                {tc('close')}
              </button>
            </div>
          </div>
        ) : picker ? (
          <div>
            <div style={{ fontSize: 13, color: 'var(--app-text-3)', marginBottom: 8 }}>
              {t('pickerIntro')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--app-violet)', background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.18)', borderRadius: 8, padding: '8px 10px', marginBottom: 12 }}>
              {t('pickerAccountNoticePrefix')} <strong>{t('pickerAccountNoticeBold')}</strong> {t('pickerAccountNoticeSuffix')}
            </div>
            {pickerBusy && <div style={{ fontSize: 12, color: 'var(--app-text-3)', marginBottom: 10 }}>{t('workingEllipsis')}</div>}
            {error && <div style={{ fontSize: 12, color: 'var(--app-bad)', marginBottom: 10 }}>{error}</div>}
            <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
              {projects.map(p => (
                <button key={p.id} onClick={() => linkExisting(p.id)} disabled={pickerBusy}
                  style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background: 'var(--app-raised)', color: 'var(--app-text)', fontSize: 13, cursor: pickerBusy ? 'not-allowed' : 'pointer' }}>
                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                  {developer && <div style={{ fontSize: 12, color: 'var(--app-text-3)', fontFamily: 'monospace' }}>{p.id} · {p.region}</div>}
                </button>
              ))}
              {!pickerBusy && projects.length === 0 && <div style={{ fontSize: 12, color: 'var(--app-text-3)' }}>{t('noExistingProjectsMsg')}</div>}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setPicker(false)} disabled={pickerBusy} style={{ flex: 1, padding: '9px 0', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background: 'transparent', color: 'var(--app-text-3)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{tc('back')}</button>
              <button onClick={createNew} disabled={pickerBusy} style={{ flex: 2, padding: '9px 0', borderRadius: 8, border: 'none', background: '#3ecf8e', color: '#06281c', fontSize: 13, fontWeight: 700, cursor: pickerBusy ? 'not-allowed' : 'pointer' }}>{t('newProjectBtn')}</button>
            </div>
          </div>
        ) : (
          <div>
            {!developer && <p style={{ fontSize: 13, color: '#a1a1b5', lineHeight: 1.6, margin: '0 0 14px' }}>{PLAIN_DATA_INTRO}</p>}
            {/* One-click OAuth connect */}
            <button onClick={oauthConnect}
              style={{ width: '100%', padding: '11px 0', borderRadius: 8, border: 'none', background: '#3ecf8e', color: '#06281c', fontSize: 14, fontWeight: 700, cursor: 'pointer', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <span style={{ fontSize: 16 }}>⚡</span> {t('connectWithSupabaseBtn')}
            </button>
            {/* Or make the keys on Supabase's own site in another tab and paste them here. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <div style={{ flex: 1, height: 1, background: 'color-mix(in srgb, var(--app-text) 8%, transparent)' }} />
              <span style={{ fontSize: 12, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{t('orPasteKeysManually')}</span>
              <div style={{ flex: 1, height: 1, background: 'color-mix(in srgb, var(--app-text) 8%, transparent)' }} />
            </div>
            <ol style={{ fontSize: 12, color: '#a1a1b5', lineHeight: 1.7, margin: '0 0 12px', paddingLeft: 18, listStyle: 'decimal' }}>
              <li><a href="https://supabase.com/dashboard/projects" target="_blank" rel="noopener noreferrer" style={{ color: '#3ecf8e' }}>Open Supabase in a new tab</a> and create a project (there is a free plan).</li>
              <li>In that project, open Settings, then API keys.</li>
              <li>Copy the project URL and the public key (&quot;anon&quot; or &quot;publishable&quot;, never the secret one) and paste them below.</li>
            </ol>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--app-text-3)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('projectUrlLabel')}</label>
              <input aria-label="https://xxxxxxxxxxxx.supabase.co" value={url} onChange={e => setUrl(e.target.value)}
                placeholder="https://xxxxxxxxxxxx.supabase.co"
                style={{ width: '100%', background: 'var(--app-raised)', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 8, padding: '10px 12px', color: 'var(--app-text)', fontSize: 13, outline: 'none', fontFamily: 'monospace' }} />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--app-text-3)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('anonKeyLabel')}</label>
              <input aria-label="eyJhbGciOiJIUzI1NiIs..." value={anonKey} onChange={e => setAnonKey(e.target.value)} type="password"
                placeholder="eyJhbGciOiJIUzI1NiIs..."
                style={{ width: '100%', background: 'var(--app-raised)', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 8, padding: '10px 12px', color: 'var(--app-text)', fontSize: 13, outline: 'none', fontFamily: 'monospace' }} />
            </div>
            {error && <div style={{ fontSize: 12, color: 'var(--app-bad)', marginBottom: 10 }}>{error}</div>}
            <div style={{ fontSize: 12, color: 'var(--app-text-3)', marginBottom: 16 }}>
              {t('findKeysHint')}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={onClose} style={{ flex: 1, padding: '9px 0', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background: 'transparent', color: 'var(--app-text-3)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{tc('cancel')}</button>
              <button onClick={connect} disabled={saving}
                style={{ flex: 2, padding: '9px 0', borderRadius: 8, border: 'none', background: saving ? '#3f3f6e' : 'var(--app-violet)', color: 'var(--app-text)', fontSize: 13, fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer' }}>
                {saving ? t('connectingEllipsis') : t('connectSupabaseCta')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
