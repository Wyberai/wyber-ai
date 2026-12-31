'use client'
import { useState, useCallback, useEffect, type ReactElement } from 'react'
import { StoreKit, STORE_KIT_ON } from './StoreKit';
import { PlainSecurity } from './PlainSecurity'
import { LaunchKitCard } from './LaunchKitCard'
import { CrashReportsCard } from './CrashReportsCard'
import { PhoneWebPublish } from './PhoneWebPublish'
import { PLAIN_SECURITY_HEADING } from '@/lib/plain-words'
import { useViewMode } from '@/lib/view-mode'
import { MOBILE_TOOLS, isShown } from '@/lib/view-features'
import dynamic from 'next/dynamic'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'
import { PanelHeader } from './ui'
import { TAB_ICONS, CLOUD_ICON_ACCENT } from './RightPanel'
import { EDITOR_SHELL_STRINGS } from '@/lib/i18n/dict/editor-shell'
import { useEditorStore } from '@/store/editor'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_MOBILE_STRINGS } from '@/lib/i18n/dict/editor-mobile'
import { COMMON_STRINGS } from '@/lib/i18n/dict/common'
import { wyberCloudCreationPaused } from '@/lib/wybercloud-pause'

interface StoreListing {
  title: string
  subtitle: string
  description: string
  keywords: string[]
  category: string
  privacyPolicyUrl: string
  supportUrl: string
  whatIsNew: string
  easConfig: object
}

function IcoSpinner() {
  return <div style={{ width: 16, height: 16, border: '2px solid rgba(14,165,233,0.2)', borderTopColor: 'var(--app-accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
}

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const t = useT(EDITOR_MOBILE_STRINGS)
  const tc = useT(COMMON_STRINGS)
  const copy = () => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  return (
    <button onClick={copy} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 5, color: 'var(--app-text-3)', cursor: 'pointer', padding: '2px 8px', fontSize: 12, fontWeight: 600 }}>
      {copied ? t('copiedLabel') : tc('copy')}
    </button>
  )
}

function Field({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>{label}</span>
        <CopyBtn text={value} />
      </div>
      <div style={{ background: 'var(--app-surface)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 7, padding: '8px 10px', fontSize: 12, color: 'var(--app-text)', lineHeight: 1.5, fontFamily: mono ? 'monospace' : 'inherit', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {value}
      </div>
    </div>
  )
}

function StoreListing({ projectId, projectName }: { projectId?: string; projectName?: string }) {
  const { files } = useEditorStore()
  const t = useT(EDITOR_MOBILE_STRINGS)
  const tc = useT(COMMON_STRINGS)
  const [listing, setListing] = useState<StoreListing | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadedFromDb, setLoadedFromDb] = useState(false)

  // Load persisted listing on mount
  useEffect(() => {
    if (!projectId || loadedFromDb) return
    setLoadedFromDb(true)
    fetch(`/api/projects/${projectId}/mobile-meta`)
      .then(r => r.json())
      .then(d => { if (d.store_listing) setListing(d.store_listing) })
      .catch(() => {})
  }, [projectId, loadedFromDb])

  const persist = useCallback(async (data: StoreListing) => {
    if (!projectId) return
    fetch(`/api/projects/${projectId}/mobile-meta`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_listing: data }),
    }).catch(() => {})
  }, [projectId])

  const generate = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      // Grab a snippet from App.tsx for context
      const appFile = Object.entries(files ?? {}).find(([p]) => p.includes('App.tsx'))
      const codeSnippet = appFile ? (appFile[1] as any).content?.slice(0, 1200) : ''

      const res = await fetch('/api/store-listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectName: projectName || 'My App', codeSnippet }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setListing(data)
      persist(data)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [files, projectName, persist])

  if (!listing && !loading) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="10" fill="rgba(14,165,233,0.06)" stroke="var(--sg-soft)" strokeWidth="1"/><path d="M13 20h14M20 13v14" stroke="var(--app-accent)" strokeWidth="2" strokeLinecap="round"/></svg>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--app-text)' }}>{t('generateStoreListingTitle')}</div>
        <div style={{ fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.5 }}>{t('generateStoreListingDesc')}</div>
        {error && <div style={{ fontSize: 12, color: 'var(--app-bad)' }}>{error}</div>}
        <button onClick={generate}
          style={{ background: 'var(--app-accent)', color: 'var(--app-on-solid)', border: 'none', borderRadius: 8, padding: '9px 22px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
          {t('generateWithAiBtn')}
        </button>
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <IcoSpinner />
        <span style={{ fontSize: 12, color: 'var(--app-text-3)' }}>{t('writingStoreListing')}</span>
      </div>
    )
  }

  if (!listing) return null

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '16px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-text)' }}>{t('appStoreListingHeader')}</span>
        <button onClick={generate}
          style={{ background: 'none', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 5, color: 'var(--app-text-3)', cursor: 'pointer', padding: '2px 8px', fontSize: 12, fontWeight: 600 }}>
          {t('regenerateBtn')}
        </button>
      </div>

      <Field label={t('fieldTitleLabel')} value={listing.title} />
      <Field label={t('fieldSubtitleLabel')} value={listing.subtitle} />
      <Field label={t('fieldCategoryLabel')} value={listing.category} />
      <Field label={tc('description')} value={listing.description} />
      <Field label={t('fieldKeywordsLabel')} value={listing.keywords.join(', ')} />
      <Field label={t('fieldWhatsNewLabel')} value={listing.whatIsNew} />
      <Field label={t('fieldPrivacyPolicyLabel')} value={listing.privacyPolicyUrl} />
      <Field label={t('fieldSupportUrlLabel')} value={listing.supportUrl} />
      <Field label={t('fieldEasConfigLabel')} value={JSON.stringify(listing.easConfig, null, 2)} mono />
    </div>
  )
}

function PublishGuide() {
  const [open, setOpen] = useState<number | null>(0)
  const t = useT(EDITOR_MOBILE_STRINGS)
  // Step bodies are literal shell commands/instructions meant to be copy-pasted
  // as-is — only the section titles are translated (see editor-mobile.ts note).
  const steps = [
    {
      title: t('stepInstallTitle'),
      body: `npm install -g eas-cli
npx expo login
eas login`,
    },
    {
      title: t('stepInitTitle'),
      body: `# Export your code first (the Export code button, or push from the GitHub tab)
# Then in the project folder:
npm install
eas build:configure
# This creates eas.json — paste the config from Store Listing tab`,
    },
    {
      title: t('stepAppleTitle'),
      body: `• Enroll at developer.apple.com ($99/year)
• Create an App ID in Certificates, Identifiers & Profiles
• In App Store Connect: create a new app, fill in metadata from Store Listing tab
• EAS handles provisioning profiles automatically with: eas build --platform ios`,
    },
    {
      title: t('stepGoogleTitle'),
      body: `• Enroll at play.google.com/console ($25 one-time)
• Create a new app, complete the store listing
• EAS handles the keystore automatically with: eas build --platform android`,
    },
    {
      title: t('stepBuildSubmitTitle'),
      // TODO: wire up EAS Build + Submit API calls — currently documentation only
      body: `# These commands run locally after downloading your code:
eas build --platform ios --profile production
eas build --platform android --profile production

# Then submit:
eas submit --platform ios
eas submit --platform android

⚠️  Binary build and submission are not automated here yet.
    Export your code, install EAS CLI, and run these commands locally.`,
    },
    {
      title: t('stepResourcesTitle'),
      body: `EAS Build docs:    https://docs.expo.dev/build/introduction/
EAS Submit docs:   https://docs.expo.dev/submit/introduction/
App Store Connect: https://appstoreconnect.apple.com
Google Play:       https://play.google.com/console`,
    },
  ]

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '16px 14px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-text)', marginBottom: 14 }}>{t('publishGuideHeader')}</div>
      {steps.map((step, i) => (
        <div key={i} style={{ marginBottom: 8, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, overflow: 'hidden' }}>
          <button onClick={() => setOpen(open === i ? null : i)}
            style={{ width: '100%', textAlign: 'left', background: open === i ? 'rgba(14,165,233,0.06)' : 'var(--app-surface)', border: 'none', padding: '10px 12px', fontSize: 12, fontWeight: 600, color: open === i ? 'var(--app-accent)' : 'var(--app-text-2)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {step.title}
            <span style={{ fontSize: 14, opacity: 0.5 }}>{open === i ? '−' : '+'}</span>
          </button>
          {open === i && (
            <div style={{ background: 'var(--app-surface)', padding: '10px 12px', fontSize: 12, color: 'var(--app-text-2)', fontFamily: 'monospace', whiteSpace: 'pre-wrap', lineHeight: 1.7, borderTop: '1px solid rgba(255,255,255,0.04)' }}>
              {step.body}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// The tools the web editor offers that also work for an Expo app. Left out on purpose, because they are built around a web
// app and would do nothing, or write web code, here: Publish and domains, Themes, Suggestions, Figma, Agent, Templates,
// Images, Connectors, Payments, SEO, Analytics, Feedback and Grow.
const CloudTab = dynamic(() => import('../cloud/CloudTab').then(m => ({ default: m.CloudTab })), { ssr: false })
const DesignBlocks = dynamic(() => import('./DesignBlocks').then(m => ({ default: m.DesignBlocks })), { ssr: false })
const AddLogin = dynamic(() => import('./AddLogin').then(m => ({ default: m.AddLogin })), { ssr: false })
const SupabasePanel = dynamic(() => import('./SupabasePanel').then(m => ({ default: m.SupabasePanel })), { ssr: false })
const GitHubPanel = dynamic(() => import('../github/GitHubPanel').then(m => ({ default: m.GitHubPanel })), { ssr: false })
const RlsScanPanel = dynamic(() => import('./RlsScanPanel').then(m => ({ default: m.RlsScanPanel })), { ssr: false })
const WyberCloudScanPanel = dynamic(() => import('./WyberCloudScanPanel').then(m => ({ default: m.WyberCloudScanPanel })), { ssr: false })
const KnowledgePanel = dynamic(() => import('./KnowledgePanel').then(m => ({ default: m.KnowledgePanel })), { ssr: false })
const VersionHistory = dynamic(() => import('./VersionHistory').then(m => ({ default: m.VersionHistory })), { ssr: false })
const ReadinessPanel = dynamic(() => import('./ReadinessPanel').then(m => ({ default: m.ReadinessPanel })), { ssr: false })
const SocialPanel = dynamic(() => import('./SocialPanel').then(m => ({ default: m.SocialPanel })), { ssr: false })
const InsightsPanel = dynamic(() => import('./InsightsPanel').then(m => ({ default: m.InsightsPanel })), { ssr: false })
const FinancialsPanel = dynamic(() => import('./FinancialsPanel').then(m => ({ default: m.FinancialsPanel })), { ssr: false })
const StoreListingPanel = dynamic(() => import('./StoreListingPanel').then(m => ({ default: m.StoreListingPanel })), { ssr: false })
const CodeEditor = dynamic(() => import('./CodeEditor').then(m => ({ default: m.CodeEditor })), { ssr: false })

type ExtraTab = 'code' | 'store' | 'publish'
type SharedTab = 'database' | 'cloud' | 'github' | 'security' | 'knowledge' | 'history' | 'blocks' | 'launch' | 'social' | 'insights' | 'money'
type Tab = SharedTab | ExtraTab

type ShellKey = keyof typeof EDITOR_SHELL_STRINGS['en']

// Same names and descriptions as the web editor's tabs.
const SHARED_TABS: { id: SharedTab; labelKey: ShellKey; descKey: ShellKey }[] = [
  { id: 'database', labelKey: 'rpTabDatabaseLabel', descKey: 'rpTabDatabaseDesc' },
  { id: 'cloud', labelKey: 'rpTabCloudLabel', descKey: 'rpTabCloudDesc' },
  { id: 'github', labelKey: 'rpTabGithubLabel', descKey: 'rpTabGithubDesc' },
  { id: 'security', labelKey: 'rpTabSecurityLabel', descKey: 'rpTabSecurityDesc' },
  { id: 'knowledge', labelKey: 'rpTabKnowledgeLabel', descKey: 'rpTabKnowledgeDesc' },
  { id: 'history', labelKey: 'rpTabHistoryLabel', descKey: 'rpTabHistoryDesc' },
  { id: 'blocks', labelKey: 'rpTabBlocksLabel', descKey: 'rpTabBlocksDesc' },
  // Phone versions of what the web editor has: is it ready, posts for social media, how it is doing, and money (RevenueCat).
  { id: 'launch', labelKey: 'rpTabActionsLabel', descKey: 'rpTabActionsDesc' },
  { id: 'social', labelKey: 'rpTabSocialLabel', descKey: 'rpTabSocialDesc' },
  { id: 'insights', labelKey: 'rpTabAnalyticsLabel', descKey: 'rpTabAnalyticsDesc' },
  { id: 'money', labelKey: 'rpTabPaymentsLabel', descKey: 'rpTabPaymentsDesc' },
]

const TAB_IDS: string[] = [...SHARED_TABS.map(d => d.id), 'code', 'store', 'publish']

const EXTRA_ICONS: Record<ExtraTab, ReactElement> = {
  code: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>,
  store: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>,
  publish: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M5 21h14" /></svg>,
}

const ICON_OF: Partial<Record<Tab, string>> = { launch: 'actions', insights: 'analytics', money: 'payments' }
const iconFor = (id: Tab): ReactElement =>
  id === 'database' ? CLOUD_ICON_ACCENT : id === 'code' || id === 'store' || id === 'publish' ? EXTRA_ICONS[id] : TAB_ICONS[ICON_OF[id] ?? id]

// Read-only: nothing saves a hand edit made here, so an editable box would lose it on reload.
function CodeView() {
  const files = useEditorStore(s => s.files)
  const activeFile = useEditorStore(s => s.activeFile)
  const setActiveFile = useEditorStore(s => s.setActiveFile)
  const paths = Object.keys(files).sort()
  if (!paths.length) return <div style={{ padding: 16, fontSize: 12, color: 'var(--app-text-3)' }}>No code yet. Describe your app in the chat to build it.</div>
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 10px', flexShrink: 0 }}>
        <select aria-label="File" value={activeFile && files[activeFile] ? activeFile : ''} onChange={e => setActiveFile(e.target.value)}
          style={{ flex: 1, minWidth: 0, padding: '7px 8px', borderRadius: 7, border: '1px solid var(--sg-line)', background: 'var(--app-surface)', color: 'var(--app-text)', fontSize: 12 }}>
          <option value="" disabled>Choose a file</option>
          {paths.map(path => <option key={path} value={path}>{path}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--app-text-3)', flexShrink: 0 }}>Read only</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}><CodeEditor readOnly /></div>
    </div>
  )
}

interface Props {
  projectId?: string
  projectName?: string
  userId?: string
  githubRepo?: string | null
  lastCommitSha?: string | null
}

export function MobileRightPanel({ projectId, projectName, userId, githubRepo, lastCommitSha }: Props) {
  const t = useT(EDITOR_MOBILE_STRINGS)
  const ts = useT(EDITOR_SHELL_STRINGS)
  const { view } = useViewMode()
  // null: the first tool of the current view. A developer tool that something on screen opened stays listed while open.
  const [chosen, setActive] = useState<Tab | null>(null)
  const active: Tab = chosen ?? (view === 'developer' ? 'database' : 'knowledge')
  useEffect(() => { setActive(current => (current && view === 'simple' && MOBILE_TOOLS[current] === 'developer' ? null : current)) }, [view])
  const wyberCloudConnected = useEditorStore(s => s.connectors?.some(c => c.service === 'cloud-database'))

  const everyTool: { id: Tab; label: string; desc: string }[] = [
    // As in the web editor: the translated database description promises a free database, which is paused.
    ...SHARED_TABS.map(d => ({ id: d.id, label: ts(d.labelKey), desc: d.id === 'database' && wyberCloudCreationPaused() ? 'WyberCloud — your existing databases' : ts(d.descKey) })),
    { id: 'code', label: 'Code', desc: 'Read the source files of your app' },
    { id: 'store', label: t('tabStoreListing'), desc: 'App Store and Play Store text, written from your app' },
    { id: 'publish', label: t('tabPublishGuide'), desc: 'How to build and submit your app' },
  ]
  const business = { label: ts('rpTabBusinessLabel'), desc: ts('rpTabBusinessDesc') }
  const tabs = view === 'developer' ? everyTool : [
    ...(['history', 'blocks', 'knowledge', 'launch', 'store', 'social', 'insights', 'money', 'publish'] as Tab[]).map(id => ({ ...everyTool.find(tab => tab.id === id)!, ...(id === 'knowledge' ? business : {}) })),
    ...everyTool.filter(tab => tab.id === active && !isShown(MOBILE_TOOLS[tab.id], view)).map(tab => (tab.id === 'security' && !wyberCloudConnected ? { ...tab, desc: PLAIN_SECURITY_HEADING } : tab)),
  ]
  const current = tabs.find(tab => tab.id === active) ?? tabs[0]

  useEffect(() => {
    const openTab = (e: Event) => {
      const tab = (e as CustomEvent).detail
      // The web editor's names for these tools (the Ready button, links from other screens) land on their phone versions.
      const name = tab === 'actions' ? 'launch' : tab === 'analytics' ? 'insights' : tab === 'payments' ? 'money' : tab === 'images' ? null : tab
      if (typeof name === 'string' && TAB_IDS.includes(name)) setActive(name as Tab)
    }
    window.addEventListener('wyber-open-panel-tab', openTab)
    return () => window.removeEventListener('wyber-open-panel-tab', openTab)
  }, [])

  // A notice in the bell leads here with ?open=payments (or insights, actions...).
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('open')
    if (!want || !/^[a-z-]{2,20}$/.test(want)) return
    const timer = setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: want })), 900)
    return () => clearTimeout(timer)
  }, [])

  // Coming back from GitHub's consent screen: open the tab the user left from.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('github') === 'connected') setActive('github')
  }, [])

  const scroll = { flex: 1, minHeight: 0, overflowY: 'auto' as const }

  return (
    //: the mobile editor is always dark, so the shared panels must resolve dark colours too.
    <div style={{ height: '100%', display: 'flex', background: 'var(--app-raised)', color: 'var(--app-text)' }}>
      <div role="navigation" aria-label="Panels" style={{ width: 44, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '8px 0', borderRight: '1px solid rgba(255,255,255,0.06)', overflowY: 'auto' }}>
        {tabs.map(tab => (
          <button key={tab.id} type="button" aria-label={tab.label} aria-current={active === tab.id ? 'true' : undefined} title={`${tab.label} — ${tab.desc}`} onClick={() => setActive(tab.id)}
            style={{ width: 38, height: 38, flexShrink: 0, borderRadius: 9, border: 'none', outline: active === tab.id ? '1px solid rgba(14,165,233,0.25)' : 'none', background: active === tab.id ? 'rgba(14,165,233,0.12)' : 'transparent', color: active === tab.id ? 'var(--app-accent)' : 'var(--app-text-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {iconFor(tab.id)}
          </button>
        ))}
      </div>

      <div role="region" aria-label={current.label} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <PanelHeader icon={iconFor(active)} title={current.label} desc={current.desc} />
        {/* Each tab has its own error boundary: a crash in one must never take down the editor or the preview. */}
        <div key={active} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <ErrorBoundary fallbackMessage={`${ts('rpPanelErrorPrefix')} ${current.label} ${ts('rpPanelErrorSuffix')}`.trim()}>
            {active === 'blocks' && <div style={scroll}><DesignBlocks /></div>}
            {active === 'database' && <div style={scroll}><div style={{ padding: '12px 12px 0' }}><AddLogin projectId={projectId || ''} /></div><CloudTab projectId={projectId || ''} /></div>}
            {active === 'cloud' && <div style={scroll}><div style={{ padding: '12px 12px 0' }}><AddLogin projectId={projectId || ''} /></div><SupabasePanel projectId={projectId || ''} /></div>}
            {active === 'github' && <div style={scroll}><GitHubPanel projectId={projectId || ''} userId={userId} githubRepo={githubRepo} lastCommitSha={lastCommitSha} /></div>}
            {active === 'security' && <div style={scroll}>{wyberCloudConnected ? <WyberCloudScanPanel projectId={projectId || ''} />
              : view === 'simple' ? <PlainSecurity projectId={projectId || ''} details={<RlsScanPanel projectId={projectId || ''} publishBadge={false} />} />
              : <><div style={{ padding: '12px 16px 0' }}><LaunchKitCard /></div><RlsScanPanel projectId={projectId || ''} publishBadge={false} /></>}</div>}
            {active === 'knowledge' && <KnowledgePanel projectId={projectId} />}
            {active === 'history' && <div style={scroll}><VersionHistory projectId={projectId || ''} canPreview={false} /></div>}
            {active === 'code' && <CodeView />}
            {active === 'launch' && <div style={scroll}><ReadinessPanel /></div>}
            {active === 'social' && <div style={scroll}><SocialPanel projectId={projectId} /></div>}
            {active === 'insights' && <div style={scroll}><InsightsPanel projectId={projectId || ''} /></div>}
            {active === 'money' && <div style={scroll}><FinancialsPanel projectId={projectId || ''} /></div>}
            {active === 'store' && <div style={scroll}><StoreListingPanel projectId={projectId} />{STORE_KIT_ON && <StoreKit projectId={projectId || ''} />}<details style={{ margin: '0 14px 14px' }}><summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--app-text-3)' }}>Build settings for the stores (EAS)</summary><StoreListing projectId={projectId} projectName={projectName} /></details></div>}
            {active === 'publish' && <><div style={{ flexShrink: 0, padding: '12px 14px 0' }}><PhoneWebPublish projectId={projectId || ''} /></div><div style={{ flexShrink: 0, padding: '12px 14px 0' }}><CrashReportsCard projectId={projectId || ''} mobile /></div><PublishGuide /></>}
          </ErrorBoundary>
        </div>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
