'use client'
import { useEffect, useState, useRef, Suspense } from 'react'
import { useEditorStore } from '@/store/editor'
import { ProtectedFilesGuard } from './ProtectedFilesGuard'
import { ChangeReview } from './ChangeReview'
import { LaunchPackEnsurer } from './LaunchPackEnsurer'
import { MoreMenu } from './MoreMenu'
import { NotificationBell } from '@/components/shared/NotificationBell'
import { SecurityAlert } from './SecurityAlert'
import { useViewFromAccount, useViewMode } from '@/lib/view-mode'
import { EDITOR_TOPBAR_STRINGS } from '@/lib/i18n/dict/editor-topbar'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'
import { ChatPanel } from './ChatPanel'
import { MobilePreviewPanel } from './MobilePreviewPanel'
import { MobileRightPanel } from './MobileRightPanel'
import { SupabaseConnector } from './SupabaseConnector'
import { TAB_ICONS } from './RightPanel'
import { Wyberman } from './Wyberman'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_MOBILE_STRINGS } from '@/lib/i18n/dict/editor-mobile'
import { COMMON_STRINGS } from '@/lib/i18n/dict/common'

interface Props {
  initialProject?: { id: string; name: string; files?: any; project_type?: string; user_id?: string; github_repo?: string | null; last_commit_sha?: string | null }
  initialProfile?: { credits: number; plan: string; email: string; id?: string }
}

export function MobileLayout({ initialProject, initialProfile }: Props) {
  const t = useT(EDITOR_MOBILE_STRINGS)
  const tc = useT(COMMON_STRINGS)
  const tb = useT(EDITOR_TOPBAR_STRINGS)
  const { view, developer } = useViewMode()
  useViewFromAccount()
  const projectFiles = useEditorStore(s => s.files)
  const { hydrateProject, resetForProject, setCredits, setConnectors, setProject } = useEditorStore()
  const liveCredits = useEditorStore(s => s.credits)
  const generating = useEditorStore(s => s.isGenerating)
  const [editingName, setEditingName] = useState(false)
  const [nameInput, setNameInput] = useState('')
  const [displayName, setDisplayName] = useState(initialProject?.name || t('defaultMobileAppName'))
  const [exporting, setExporting] = useState(false)
  const [showSupabase, setShowSupabase] = useState(false)

  // Download the full Expo/React Native source as a ZIP — the "own your code"
  // path. Reuses /api/export (format:'zip'), which sanitizes + secret-scans
  // and now ships Expo-specific run instructions for react-native projects.
  const exportCode = async () => {
    if (exporting || !initialProject?.id) return
    setExporting(true)
    try {
      const res = await fetch('/api/export', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: initialProject.id, format: 'zip' }),
      })
      if (res.ok) {
        const url = URL.createObjectURL(await res.blob())
        const a = document.createElement('a')
        a.href = url; a.download = `${(displayName || 'wyber-app').replace(/[^a-z0-9]/gi, '-')}.zip`; a.click()
        URL.revokeObjectURL(url)
      } else {
        const d = await res.json().catch(() => ({}))
        alert(d.error || t('exportFailedError'))
      }
    } catch { alert(t('exportFailedError')) }
    setExporting(false)
  }

  // Narrow-screen handling: the 3-column layout (chat + preview + store) overflows
  // a phone, leaving only the chat reachable. Below the breakpoint show one panel
  // at a time with a bottom tab bar so the preview is always reachable.
  const [isNarrow, setIsNarrow] = useState(false)
  const [mobileView, setMobileView] = useState<'preview' | 'chat' | 'store'>('chat')
  const { isGenerating } = useEditorStore()
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 820px)')
    const apply = () => setIsNarrow(mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
  // A multi-pass staged build is a SEQUENCE of separate generation calls
  // (scaffold, each fill batch, the wire-up pass), each independently
  // flipping isGenerating true→false→true as it starts/finishes — not one
  // continuous true span. Auto-switching on every true transition yanked the
  // user back to Preview after every single pass, even if they deliberately
  // switched to Chat to read the agent-team progress mid-build. Only treat
  // this as "a new build/turn just started" (and worth auto-switching for)
  // when the previous idle gap was long enough to be a real pause between
  // user turns, not the ~300-1500ms gap between internal passes.
  const lastIdleAt = useRef(0)
  const wasGenerating = useRef(false)
  useEffect(() => {
    if (isGenerating) {
      const idleGap = lastIdleAt.current ? Date.now() - lastIdleAt.current : Infinity
      if (isNarrow && !wasGenerating.current && idleGap > 3000) setMobileView('preview')
    } else {
      lastIdleAt.current = Date.now()
    }
    wasGenerating.current = isGenerating
  }, [isGenerating, isNarrow])

  // The same editor events the web layout answers. Without these, "Open database" in the chat and the panels' "Connect
  // Supabase" and "send to chat" buttons did nothing in the mobile editor.
  useEffect(() => {
    const openSupabase = () => setShowSupabase(true)
    const openTab = (e: Event) => setMobileView((e as CustomEvent).detail === 'chat' ? 'chat' : 'store')
    const toChat = () => setMobileView('chat')
    const toView = (e: Event) => {
      const view = (e as CustomEvent).detail
      if (view === 'chat' || view === 'preview') setMobileView(view)
    }
    const listeners: [string, (e: Event) => void][] = [
      ['wyber-open-supabase', openSupabase], ['wyber-open-panel-tab', openTab],
      ['wyber-request-mobile-view', toView], ['wyber:chat-prompt', toChat],
    ]
    listeners.forEach(([name, fn]) => window.addEventListener(name, fn))
    // Back from GitHub's consent screen: show the tools, where the GitHub tab is already open.
    if (new URLSearchParams(window.location.search).get('github') === 'connected') setMobileView('store')
    return () => listeners.forEach(([name, fn]) => window.removeEventListener(name, fn))
  }, [])
  const openGitHub = () => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'github' }))

  const saveRename = async () => {
    const newName = nameInput.trim()
    setEditingName(false)
    if (!newName || newName === displayName || !initialProject?.id) return
    setDisplayName(newName)
    document.title = `${newName} — WyberAi`
    try { await fetch('/api/projects/rename', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: initialProject.id, name: newName }) }) } catch {}
  }

  // Tell the page-level hydration watchdog React is alive (see project/[id]/page.tsx).
  useEffect(() => { (window as unknown as { __wyber_hydrated?: boolean }).__wyber_hydrated = true }, [])
  // The balance was printed from the page-load value, so it stayed stale after builds. Show the live balance and re-read it when the tab is visible again.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      fetch('/api/credits/deduct', { method: 'GET' }).then(r => r.json()).then(d => { if (typeof d?.credits === 'number') setCredits(d.credits) }).catch(() => {})
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => { document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh) }
  }, [setCredits])
  // A build charges while it runs; read the balance again the moment it ends.
  useEffect(() => {
    if (generating) return
    fetch('/api/credits/deduct', { method: 'GET' }).then(r => r.json()).then(d => { if (typeof d?.credits === 'number') setCredits(d.credits) }).catch(() => {})
  }, [generating, setCredits])

  useEffect(() => {
    if (!initialProject?.id) return
    resetForProject()

    const project = {
      id: initialProject.id,
      name: initialProject.name ?? 'Untitled',
      framework: 'react-native' as any,
      createdAt: Date.now(),
      userId: initialProject.user_id ?? '',
    }

    if (initialProfile?.credits !== undefined) setCredits(initialProfile.credits)

    setProject(project)

    Promise.all([
      fetch(`/api/projects/messages?projectId=${initialProject.id}`).then(r => r.json()).catch(() => ({ messages: [] })),
      fetch(`/api/projects/knowledge?projectId=${initialProject.id}`).then(r => r.json()).catch(() => ({ knowledge: '' })),
      fetch(`/api/connectors?projectId=${initialProject.id}`).then(r => r.ok ? r.json() : { connectors: [] }).catch(() => ({ connectors: [] })),
    ]).then(([msgData, kData, cData]) => {
      hydrateProject({
        project,
        files: (initialProject.files && Object.keys(initialProject.files).length > 0) ? initialProject.files : undefined,
        messages: msgData.messages || [],
        knowledge: kData.knowledge || '',
      })
      if (cData.connectors?.length) setConnectors(cData.connectors)
    })
  }, [initialProject?.id])

  // The project row is created with a prompt-slice name and renamed by Haiku
  // ~2-4s later (creation-time smart naming) — but this header renders the
  // SSR snapshot, so mobile projects kept showing the raw prompt slice for
  // the whole session (IDELayout got this refetch; MobileLayout never did).
  // One delayed refetch picks up the smart name.
  useEffect(() => {
    if (!initialProject?.id) return
    const t = setTimeout(async () => {
      try {
        const { createClient } = await import('@/lib/supabase/client')
        const { data } = await createClient().from('projects').select('name').eq('id', initialProject.id).single()
        if (data?.name) {
          setDisplayName(prev => (data.name !== prev ? data.name : prev))
          document.title = `${data.name} — WyberAi`
        }
      } catch { /* best-effort — worst case the prompt-slice name stays */ }
    }, 4000)
    return () => clearTimeout(t)
  }, [initialProject?.id])

  // Refresh connector state after any connect/disconnect so banners keyed on
  // it (e.g. "connect a database" above the preview) update without a reload.
  useEffect(() => {
    if (!initialProject?.id) return
    const refresh = () => {
      fetch(`/api/connectors?projectId=${initialProject.id}`)
        .then(r => r.ok ? r.json() : { connectors: [] })
        .then(d => setConnectors(d.connectors ?? []))
        .catch(() => {})
    }
    window.addEventListener('wyber-connectors-changed', refresh)
    return () => window.removeEventListener('wyber-connectors-changed', refresh)
  }, [initialProject?.id])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', paddingBottom: 'env(safe-area-inset-bottom, 0px)', background: '#05080d', overflow: 'hidden' }}>
      {/* Its own error boundary, in a box that takes no layout space, so it can never break the editor. */}
      <div style={{ position: 'fixed', bottom: 0, right: 0, zIndex: 10000 }}><ErrorBoundary fallbackMessage="The protected files check stopped"><ProtectedFilesGuard /></ErrorBoundary><ErrorBoundary fallbackMessage="The change review stopped"><ChangeReview /></ErrorBoundary><ErrorBoundary fallbackMessage="The launch pack check stopped"><LaunchPackEnsurer /></ErrorBoundary></div>
      {/* Top bar */}
      <div role="banner" style={{ height: 48, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 12, borderBottom: '1px solid rgba(255,255,255,0.06)', background: '#10121a', flexShrink: 0 }}>
        <a href="/dashboard" style={{ textDecoration: 'none' }}>
          <WyberLogo markSize={22} wordmarkSize={13} />
        </a>
        <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.08)' }} />
        {editingName ? (
          <input
            autoFocus
            value={nameInput}
            onChange={e => setNameInput(e.target.value)}
            onBlur={saveRename}
            onKeyDown={e => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setEditingName(false); }}
            style={{ fontSize: 12, color: '#fafafa', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 5, padding: '1px 6px', outline: 'none', fontFamily: 'var(--font-display)' }}
          />
        ) : (
          <span
            onClick={() => { setNameInput(displayName); setEditingName(true); }}
            title={t('clickToRenameTitle')}
            style={{ fontSize: 13, color: '#9aa8bb', fontFamily: 'var(--font-display)', cursor: 'pointer', padding: '1px 4px', borderRadius: 4, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.06)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          >{displayName}</span>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <NotificationBell />
          <SecurityAlert projectId={initialProject?.id} files={projectFiles} building={generating} published={null} />
          {developer && <button
            onClick={openGitHub} type="button" aria-label="GitHub" title="Connect GitHub and push your code"
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#d4d4d8', cursor: 'pointer', fontFamily: 'inherit' }}
          >
            <span style={{ display: 'flex', width: 14, height: 14, alignItems: 'center', justifyContent: 'center', transform: 'scale(0.75)' }}>{TAB_ICONS.github}</span>
            {!isNarrow && 'GitHub'}
          </button>}
          {developer && <button
            onClick={exportCode} type="button" aria-label="Export code"
            disabled={exporting || !initialProject?.id}
            title="Download the full Expo / React Native source code"
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#d4d4d8', cursor: exporting ? 'wait' : 'pointer', fontFamily: 'inherit' }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
            {!isNarrow && (exporting ? 'Exporting…' : 'Export code')}
          </button>}
          <button type="button" onClick={() => setShowSupabase(true)} style={{ fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#d4d4d8', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>{tb('loginAndData')}</button>
          {view === 'simple' && <MoreMenu label={tb('moreMenu')} buttonStyle={{ fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#d4d4d8', cursor: 'pointer', fontFamily: 'inherit' }}
            items={[{ label: tb('menuHelp'), href: '/docs' }, { label: tb('menuDevMode'), href: '/settings?tab=profile', quiet: true }]} />}
          {!isNarrow && <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: 'rgba(14,165,233,0.12)', color: '#0EA5E9', letterSpacing: '0.04em' }}>MOBILE</span>}
          {initialProfile && (
            <span style={{ fontSize: 12, color: '#8391a7', whiteSpace: 'nowrap' }}>{liveCredits} cr</span>
          )}
        </div>
      </div>

      {/* Main layout — 3 columns on desktop, one-panel-at-a-time on narrow screens */}
      {isNarrow ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: mobileView === 'chat' ? 'flex' : 'none', flexDirection: 'column' }}>
            <Suspense fallback={<div style={{ flex: 1 }} />}>
              <ChatPanel projectId={initialProject?.id} userId={initialProfile?.id} projectType="mobile" />
            </Suspense>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', flexDirection: 'column', display: mobileView === 'preview' ? 'flex' : 'none' }}>
            <MobilePreviewPanel projectId={initialProject?.id} />
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', flexDirection: 'column', display: mobileView === 'store' ? 'flex' : 'none' }}>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <MobileRightPanel projectId={initialProject?.id} projectName={initialProject?.name} userId={initialProfile?.id} githubRepo={initialProject?.github_repo} lastCommitSha={initialProject?.last_commit_sha} />
            </div>
          </div>
          <div style={{ display: 'flex', flexShrink: 0, borderTop: '1px solid rgba(255,255,255,0.06)', background: '#10121a' }}>
            {([['chat', 'Chat'], ['preview', 'Preview'], ['store', 'Tools']] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setMobileView(key)}
                style={{
                  flex: 1, padding: '12px 0', fontSize: 13, fontWeight: 600, border: 'none', cursor: 'pointer',
                  background: mobileView === key ? 'rgba(14,165,233,0.10)' : 'transparent',
                  color: mobileView === key ? '#0EA5E9' : '#8797ab',
                  borderTop: mobileView === key ? '2px solid #0EA5E9' : '2px solid transparent',
                }}
              >{label}</button>
            ))}
          </div>
        </div>
      ) : (
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
        {/* Left: Chat */}
        <div style={{ width: 380, flexShrink: 0, borderRight: '1px solid rgba(255,255,255,0.06)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <Suspense fallback={<div style={{ flex: 1 }} />}>
            <ChatPanel
              projectId={initialProject?.id}
              userId={initialProfile?.id}
              projectType="mobile"
            />
          </Suspense>
        </div>

        {/* Center: Preview */}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <MobilePreviewPanel projectId={initialProject?.id} />
        </div>

        {/* Right: Store Listing + Publish Guide */}
        <div style={{ width: 340, flexShrink: 0, borderLeft: '1px solid rgba(255,255,255,0.06)', overflow: 'hidden' }}>
          <MobileRightPanel
            projectId={initialProject?.id}
            projectName={initialProject?.name}
            userId={initialProfile?.id}
            githubRepo={initialProject?.github_repo}
            lastCommitSha={initialProject?.last_commit_sha}
          />
        </div>
      </div>
      )}
      {/* Self-isolated (own ErrorBoundary, read-only against preview state) —
          safe to mount here per the preview-isolation rule. */}
      <Wyberman />
      {showSupabase && <SupabaseConnector onClose={() => setShowSupabase(false)} />}
    </div>
  )
}
