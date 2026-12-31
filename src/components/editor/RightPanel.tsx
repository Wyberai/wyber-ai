'use client';
import { DataRows, DATA_BROWSER_ON } from './DataRows'
import { TryChange, DATA_TRY_ON } from './TryChange'
import { ServerFunctions, APP_FUNCTIONS_ON } from './ServerFunctions'
import { AppAiCard, APP_AI_CARD_ON } from './AppAiCard'
import { UserConnections, USER_CONNECTIONS_ON } from './UserConnections'
import { useRef, useState, useEffect, type ReactElement } from 'react';
import { PlainSecurity } from './PlainSecurity';
import { TrustLink, TRUST_PAGE_ON } from './TrustLink';
import { LookCheck, LOOK_CHECK_ON } from './LookCheck';
import { AdPlanner, AD_PLAN_ON } from './AdPlanner';
import { StoreKit, STORE_KIT_ON } from './StoreKit';
import { LaunchKitCard } from './LaunchKitCard';
import { PLAIN_SECURITY_HEADING } from '@/lib/plain-words';
import { useViewMode } from '@/lib/view-mode';
import { isPhoneProject } from '@/lib/is-phone-project';
import { DEVELOPER_ONLY_TOOLS, GENERAL_PANEL, PANEL_GROUPS, PANEL_IN_GENERAL, isPanelGroup, placeFor, type PanelGroup, type PanelTool } from '@/lib/view-features';
import dynamic from 'next/dynamic';
import { useEditorStore } from '@/store/editor';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { PanelHeader } from './ui';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_SHELL_STRINGS } from '@/lib/i18n/dict/editor-shell';
import { wyberCloudCreationPaused } from '@/lib/wybercloud-pause'

const ChatPanel       = dynamic(() => import('./ChatPanel').then(m => ({ default: m.ChatPanel })), { ssr: false });
const KnowledgePanel  = dynamic(() => import('./KnowledgePanel').then(m => ({ default: m.KnowledgePanel })), { ssr: false });
const TemplateGallery = dynamic(() => import('../templates/TemplateGallery').then(m => ({ default: m.TemplateGallery })), { ssr: false });
const BusinessTools   = dynamic(() => import('./BusinessTools').then(m => ({ default: m.BusinessTools })), { ssr: false });
const DesignBlocks    = dynamic(() => import('./DesignBlocks').then(m => ({ default: m.DesignBlocks })), { ssr: false });
const AddLogin        = dynamic(() => import('./AddLogin').then(m => ({ default: m.AddLogin })), { ssr: false });
const ThemePanel      = dynamic(() => import('../themes/ThemePanel').then(m => ({ default: m.ThemePanel })), { ssr: false });
const SuggestionsPanel = dynamic(() => import('../suggestions/SuggestionsPanel').then(m => ({ default: m.SuggestionsPanel })), { ssr: false });
const ConnectorsPanel = dynamic(() => import('./ConnectorsPanel').then(m => ({ default: m.ConnectorsPanel })), { ssr: false });
const VersionHistory  = dynamic(() => import('./VersionHistory').then(m => ({ default: m.VersionHistory })), { ssr: false });
const AgentMode       = dynamic(() => import('../agent/AgentMode').then(m => ({ default: m.AgentMode })), { ssr: false });
const FigmaImportPanel = dynamic(() => import('./FigmaImportPanel').then(m => ({ default: m.FigmaImportPanel })), { ssr: false });
const RlsScanPanel    = dynamic(() => import('./RlsScanPanel').then(m => ({ default: m.RlsScanPanel })), { ssr: false });
const ActionsPanel   = dynamic(() => import('./ActionsPanel').then(m => ({ default: m.ActionsPanel })), { ssr: false });
const SecurityBeastPanel = dynamic(() => import('./SecurityBeastPanel').then(m => ({ default: m.SecurityBeastPanel })), { ssr: false });
const WyberCloudScanPanel = dynamic(() => import('./WyberCloudScanPanel').then(m => ({ default: m.WyberCloudScanPanel })), { ssr: false });
const SupabasePanel   = dynamic(() => import('./SupabasePanel').then(m => ({ default: m.SupabasePanel })), { ssr: false });
const LaunchReadinessPanel = dynamic(() => import('./LaunchReadinessPanel').then(m => ({ default: m.LaunchReadinessPanel })), { ssr: false });
const FounderChecklistPanel = dynamic(() => import('./FounderChecklistPanel').then(m => ({ default: m.FounderChecklistPanel })), { ssr: false });
const ReadinessPanel  = dynamic(() => import('./ReadinessPanel').then(m => ({ default: m.ReadinessPanel })), { ssr: false });
const MediaPanel      = dynamic(() => import('./MediaPanel').then(m => ({ default: m.MediaPanel })), { ssr: false });
const CloudTab        = dynamic(() => import('../cloud/CloudTab').then(m => ({ default: m.CloudTab })), { ssr: false });
const MoneyHub        = dynamic(() => import('./MoneyHub').then(m => ({ default: m.MoneyHub })), { ssr: false });
const GrowPanel       = dynamic(() => import('./GrowPanel').then(m => ({ default: m.GrowPanel })), { ssr: false });
const StoreListingPanel = dynamic(() => import('./StoreListingPanel').then(m => ({ default: m.StoreListingPanel })), { ssr: false });
const SeoGuide         = dynamic(() => import('./SeoGuide').then(m => ({ default: m.SeoGuide })), { ssr: false });
const SocialPanel     = dynamic(() => import('./SocialPanel').then(m => ({ default: m.SocialPanel })), { ssr: false });
const SeoScanPanel    = dynamic(() => import('./SeoScanPanel').then(m => ({ default: m.SeoScanPanel })), { ssr: false });
const InsightsPanel   = dynamic(() => import('./InsightsPanel').then(m => ({ default: m.InsightsPanel })), { ssr: false });
const FeedbackPanel   = dynamic(() => import('./FeedbackPanel').then(m => ({ default: m.FeedbackPanel })), { ssr: false });
const GitHubPanel     = dynamic(() => import('../github/GitHubPanel').then(m => ({ default: m.GitHubPanel })), { ssr: false });

interface Props {
  projectId?: string;
  userId?: string;
  projectName?: string;
  githubRepo?: string;
  lastCommitSha?: string;
  onClose?: () => void;
  /** India-only tabs (Grow: WhatsApp + UPI) — see IDELayout. */
  indiaFeatures?: boolean;
}

const INDIA_ONLY_TABS: ReadonlySet<Tab> = new Set<Tab>(['grow']);

type Tab = 'chat' | 'agent' | 'figma' | 'knowledge' | 'templates' | 'database' | 'security' | 'actions' | 'themes' | 'blocks' | 'tools' | 'suggestions' | 'images' | 'connectors' | 'history' | 'github' | 'cloud' | 'payments' | 'grow' | 'seo' | 'analytics' | 'feedback' | 'social' | 'store';

export const TAB_ICONS: Record<string, ReactElement> = {
  chat: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>,
  agent: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>,
  figma: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="2" x2="12" y2="22"/><path d="M5 9h7M5 15h7M12 9h7M12 15h7"/></svg>,
  knowledge: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>,
  templates: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>,
  database: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>,
  security: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>,
  actions: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 17.5h7M17.5 14v7"/></svg>,
  themes: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10M12 2a15.3 15.3 0 00-4 10 15.3 15.3 0 004 10M2 12h20"/></svg>,
  tools: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/></svg>,
  blocks: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="6" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>,
  suggestions: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.8 5.5L19 10l-5.2 1.5L12 17l-1.8-5.5L5 10l5.2-1.5z"/><path d="M19 3v4M17 5h4"/></svg>,
  images: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>,
  connectors: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.5 13.5l7 3.5M15.5 7l-7 3.5"/></svg>,
  payments: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>,
  grow: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/></svg>,
  social: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>,
  store: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>,
  seo: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  analytics: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  feedback: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 01-2 2H8l-5 4V6a2 2 0 012-2h14a2 2 0 012 2z"/><circle cx="9" cy="11" r="0.8" fill="currentColor" stroke="none"/><circle cx="13" cy="11" r="0.8" fill="currentColor" stroke="none"/><circle cx="17" cy="11" r="0.8" fill="currentColor" stroke="none"/></svg>,
  history: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 106 5.3L3 8"/><path d="M12 7v5l3 2"/></svg>,
  github: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 00-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0020 4.77 5.07 5.07 0 0019.91 1S18.73.65 16 2.48a13.38 13.38 0 00-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 005 4.77a5.44 5.44 0 00-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 009 18.13V22"/></svg>,
  cloud: <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M21.362 9.354H12V.396a.396.396 0 0 0-.716-.233L2.203 12.424l-.401.562a1.04 1.04 0 0 0 .836 1.659H12v8.959a.396.396 0 0 0 .716.233l9.081-12.261.401-.562a1.04 1.04 0 0 0-.836-1.66z" fill="#3ECF8E"/></svg>,
};

// WyberCloud is the free-database USP, not just another utility tab — it
// gets a permanent colored treatment (gradient fill + badge dot) so it
// doesn't blend into the row of monochrome utility icons. This is scoped
// entirely to the 'cloud' id and never touches the other tabs' styling.
export const CLOUD_ICON_ACCENT = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M7.5 18.5a4.5 4.5 0 0 1-.9-8.91 5.5 5.5 0 0 1 10.63-2.02A4.5 4.5 0 0 1 16.5 18.5h-9Z"
      fill="url(#rpCloudGrad)"
    />
    <defs>
      <linearGradient id="rpCloudGrad" x1="2" y1="4" x2="20" y2="19" gradientUnits="userSpaceOnUse">
        <stop stopColor="var(--app-accent)" />
        <stop offset="1" stopColor="#2563eb" />
      </linearGradient>
    </defs>
  </svg>
);

const TAB_DEFS: { id: Tab; labelKey: keyof typeof EDITOR_SHELL_STRINGS['en']; descKey: keyof typeof EDITOR_SHELL_STRINGS['en'] }[] = [
  { id: 'chat',       labelKey: 'rpTabChatLabel',       descKey: 'rpTabChatDesc' },
  { id: 'agent',      labelKey: 'rpTabAgentLabel',      descKey: 'rpTabAgentDesc' },
  { id: 'figma',      labelKey: 'rpTabFigmaLabel',      descKey: 'rpTabFigmaDesc' },
  { id: 'knowledge',  labelKey: 'rpTabKnowledgeLabel',  descKey: 'rpTabKnowledgeDesc' },
  { id: 'database',   labelKey: 'rpTabDatabaseLabel',   descKey: 'rpTabDatabaseDesc' },
  { id: 'security',   labelKey: 'rpTabSecurityLabel',   descKey: 'rpTabSecurityDesc' },
  { id: 'actions',    labelKey: 'rpTabActionsLabel',    descKey: 'rpTabActionsDesc' },
  { id: 'themes',     labelKey: 'rpTabThemesLabel',     descKey: 'rpTabThemesDesc' },
  { id: 'tools',      labelKey: 'rpTabToolsLabel',      descKey: 'rpTabToolsDesc' },
  { id: 'blocks',     labelKey: 'rpTabBlocksLabel',     descKey: 'rpTabBlocksDesc' },
  { id: 'suggestions', labelKey: 'rpTabSuggestionsLabel', descKey: 'rpTabSuggestionsDesc' },
  { id: 'images',     labelKey: 'rpTabImagesLabel',     descKey: 'rpTabImagesDesc' },
  { id: 'connectors', labelKey: 'rpTabConnectorsLabel', descKey: 'rpTabConnectorsDesc' },
  { id: 'payments',   labelKey: 'rpTabPaymentsLabel',   descKey: 'rpTabPaymentsDesc' },
  { id: 'grow',       labelKey: 'rpTabGrowLabel',       descKey: 'rpTabGrowDesc' },
  { id: 'seo',      labelKey: 'rpTabSeoLabel',        descKey: 'rpTabSeoDesc' },
  { id: 'social',   labelKey: 'rpTabSocialLabel',     descKey: 'rpTabSocialDesc' },
  { id: 'store',    labelKey: 'rpTabStoreLabel',      descKey: 'rpTabStoreDesc' },
  { id: 'analytics',  labelKey: 'rpTabAnalyticsLabel',  descKey: 'rpTabAnalyticsDesc' },
  { id: 'feedback',   labelKey: 'rpTabFeedbackLabel',   descKey: 'rpTabFeedbackDesc' },
  { id: 'history',    labelKey: 'rpTabHistoryLabel',    descKey: 'rpTabHistoryDesc' },
  { id: 'github',     labelKey: 'rpTabGithubLabel',     descKey: 'rpTabGithubDesc' },
  { id: 'cloud',      labelKey: 'rpTabCloudLabel',      descKey: 'rpTabCloudDesc' },
];

export function RightPanel({ projectId, userId, githubRepo, lastCommitSha, onClose, indiaFeatures = false }: Props) {
  const t = useT(EDITOR_SHELL_STRINGS);
  // General shows seven entries, two of which hold several tools; Developer mode shows every tool (lib/view-features).
  const { view } = useViewMode();
  const [active, setActive] = useState<Tab | PanelGroup>('chat');
  const [section, setSection] = useState<Tab>('seo');
  const viewRef = useRef(view);
  viewRef.current = view;
  const sectionRef = useRef(section);
  sectionRef.current = section;
  useEffect(() => {
    setActive(current => {
      // From a group, land on the tool that was in front. (Not simply the group's first: Grow is only offered in India.)
      if (isPanelGroup(current)) return current;
      if (view === 'simple' && PANEL_IN_GENERAL[current as PanelTool] === 'developer') return 'chat';
      return placeFor(view, current as PanelTool).tab as Tab | PanelGroup;
    });
  }, [view]);
  const scrollStyle = { height: '100%', overflowY: 'auto' as const };
  const { files, setFiles, project } = useEditorStore();
  // Which data-leak scanner to show in the Security tab: a project's database
  // connector is one or the other, never both, so whichever is actually
  // connected wins. Defaults to the Supabase scanner (its own empty state
  // already explains "connect Supabase to run a scan") when neither is.
  const connectors = useEditorStore(s => s.connectors);
  const wyberCloudConnected = connectors?.some(c => c.service === 'cloud-database');

  // One-time badge dot on the Suggestions tab, shown the first time a project
  // has something built (hasGeneratedFiles flips true) and cleared for good
  // once the user actually opens the tab — not a permanent identity marker
  // like Cloud's, just a "there's something new here" nudge.
  const hasGeneratedFiles = useEditorStore(s => s.hasGeneratedFiles);
  const [showSuggestionsBadge, setShowSuggestionsBadge] = useState(false);
  // A dot on Actions until it has been opened once on this browser.
  const [showActionsBadge, setShowActionsBadge] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem('wyber_actions_seen')) setShowActionsBadge(true); } catch { /* private mode */ } }, []);
  useEffect(() => {
    if (!hasGeneratedFiles || !projectId) return;
    try {
      const key = `wyber_suggestions_seen_${projectId}`;
      if (!localStorage.getItem(key)) setShowSuggestionsBadge(true);
    } catch { /* private mode */ }
  }, [hasGeneratedFiles, projectId]);

  // Resolve tab copy at render time (hooks can't run at module scope) —
  // see ProjectTypeChooser.tsx for the same pattern.
  const visibleDefs = TAB_DEFS.filter(def => indiaFeatures || !INDIA_ONLY_TABS.has(def.id));
  // The translated database description promises a free database, which is not on offer while creation is paused.
  const everyTool = visibleDefs.map(def => ({ id: def.id as Tab | PanelGroup, label: t(def.labelKey), desc: def.id === 'database' && wyberCloudCreationPaused() ? 'WyberCloud — your existing databases' : t(def.descKey) }));
  const generalEntry = (id: Tab | PanelGroup) => {
    if (id === 'style') return { id, label: t('rpTabStyleLabel'), desc: t('rpTabStyleDesc') };
    if (id === 'customers') return { id, label: t('rpTabCustomersLabel'), desc: t('rpTabCustomersDesc') };
    if (id === 'knowledge') return { id, label: t('rpTabBusinessLabel'), desc: t('rpTabBusinessDesc') };
    if (id === 'security' && !wyberCloudConnected) return { ...everyTool.find(tool => tool.id === id)!, desc: PLAIN_SECURITY_HEADING };
    return everyTool.find(tool => tool.id === id)!;
  };
  // A developer tool that something on screen opened is listed while it is open, so the person can see where they are.
  const opened = view === 'simple' && !isPanelGroup(active) && PANEL_IN_GENERAL[active as PanelTool] === 'developer'
    ? everyTool.filter(tool => tool.id === active).map(tool => (tool.id === 'security' && !wyberCloudConnected ? { ...tool, desc: PLAIN_SECURITY_HEADING } : tool))
    : [];
  // Both views list the same entries; Developer mode adds the technical tools after them.
  const developerExtras = view === 'developer' ? DEVELOPER_ONLY_TOOLS.map(id => everyTool.find(tool => tool.id === id)).filter((tool): tool is NonNullable<typeof tool> => !!tool) : [];
  const TABS = [...(GENERAL_PANEL as readonly (Tab | PanelGroup)[]).map(generalEntry), ...developerExtras, ...opened];
  const iconOf = (id: Tab | PanelGroup) => TAB_ICONS[id === 'style' ? 'themes' : id === 'customers' ? 'grow' : id];
  const plainNames: Partial<Record<string, string>> = view === 'simple' ? { seo: t('custGoogle'), social: t('rpTabSocialLabel'), store: t('rpTabStoreLabel'), feedback: t('custComments') } : {};
  const phoneApp = isPhoneProject(project, files as never);
  const customerTools = everyTool.filter(tool => (PANEL_GROUPS.customers as readonly string[]).includes(tool.id)).filter(tool => (phoneApp ? tool.id !== 'grow' && tool.id !== 'seo' : tool.id !== 'store')).map(tool => ({ ...tool, label: plainNames[tool.id] ?? tool.label }));
  const customerSection = customerTools.some(tool => tool.id === section) ? section : (customerTools[0]?.id ?? 'seo');

  // Deep-link into a specific tab from elsewhere in the editor (e.g. the
  // SecurityReportCard's "Open full security scan" → 'security'). Same
  // CustomEvent pattern as wyber-request-mobile-view.
  useEffect(() => {
    const handler = (e: Event) => {
      const tab = (e as CustomEvent).detail;
      if (typeof tab === 'string' && TAB_DEFS.some(d => d.id === tab) && (indiaFeatures || !INDIA_ONLY_TABS.has(tab as Tab))) {
        const place = placeFor(viewRef.current, tab as PanelTool);
        setActive(place.tab as Tab | PanelGroup);
        if (place.section) setSection(place.section as Tab);
      }
    };
    window.addEventListener('wyber-open-panel-tab', handler);
    return () => window.removeEventListener('wyber-open-panel-tab', handler);
  }, [indiaFeatures]);

  // A notice in the bell leads here with ?open=payments (or insights, actions...): open that panel once the page is ready.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('open');
    if (!want || !/^[a-z-]{2,20}$/.test(want)) return;
    const timer = setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: want })), 900);
    return () => clearTimeout(timer);
  }, []);

  const [named, setNamed] = useState(false);
  const namesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (namesTimer.current) clearTimeout(namesTimer.current); }, []);

  // FigmaImportPanel callback — add the imported component to the editor store and switch to chat
  const handleFigmaImport = (code: string, fileName: string) => {
    const path = `components/${fileName.replace(/\s+/g, '')}Figma.tsx`;
    setFiles({ ...files, [path]: { path, content: code, language: 'typescript' } });
    setActive('chat');
  };

  return (
    <div style={{ display: 'flex', height: '100%', background: 'transparent' }}>
      {/* Icon sidebar */}
      <div style={{ width: 56, flexShrink: 0, position: 'relative' }}>
      <div role="navigation" aria-label="Panels" className="ed-dock"
        onMouseEnter={() => { namesTimer.current = setTimeout(() => setNamed(true), 350); }}
        onMouseLeave={() => { if (namesTimer.current) clearTimeout(namesTimer.current); setNamed(false); }}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: named ? 200 : 56, zIndex: 40, overflowX: 'hidden', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: named ? 'stretch' : 'center', borderRight: '1px solid var(--ide-border)', background: named ? 'var(--bg-surface)' : 'transparent', padding: named ? '12px 6px' : '12px 0', gap: 4, boxShadow: named ? '8px 0 24px color-mix(in srgb, var(--app-text) 18%, transparent)' : 'none' }}>
        {TABS.map(tab => {
          const isCloud = tab.id === 'database';
          return (
          <button key={tab.id} type="button" aria-label={tab.label} aria-current={active === tab.id ? 'true' : undefined} onClick={() => {
            setActive(tab.id);
            if (tab.id === 'actions') { setShowActionsBadge(false); try { localStorage.setItem('wyber_actions_seen', '1'); } catch { /* private mode */ } }
            if (tab.id === 'suggestions' || tab.id === 'style') {
              setShowSuggestionsBadge(false);
              if (projectId) { try { localStorage.setItem(`wyber_suggestions_seen_${projectId}`, '1'); } catch { /* private mode */ } }
            }
          }} title={`${tab.label} — ${tab.desc}`}
            style={{
              width: named ? '100%' : 42, height: 42, minHeight: 28, padding: named ? '0 10px' : 0, gap: 10, borderRadius: 14, border: isCloud ? '1px solid rgba(37,99,235,0.35)' : 'none',
              background: active === tab.id
                ? 'var(--brand-glow-soft, rgba(14,165,233,0.12))'
                : isCloud ? 'rgba(37,99,235,0.12)' : 'transparent',
              color: active === tab.id ? 'var(--brand-accent, var(--app-accent))' : 'var(--ide-text3)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: named ? 'flex-start' : 'center', position: 'relative',
              fontSize: 16, transition: 'all var(--brand-dur-fast, 0.15s) var(--brand-ease, ease)',
              outline: 'none',
              boxShadow: active === tab.id ? 'inset 0 0 0 1.5px color-mix(in srgb, var(--app-accent) 55%, transparent)' : 'none',
            }}
            onMouseEnter={e => { if (active !== tab.id) (e.currentTarget as HTMLElement).style.background = isCloud ? 'rgba(37,99,235,0.2)' : 'color-mix(in srgb, var(--app-text) 5%, transparent)'; }}
            onMouseLeave={e => { if (active !== tab.id) (e.currentTarget as HTMLElement).style.background = isCloud ? 'rgba(37,99,235,0.12)' : 'transparent'; }}
          >
            {isCloud ? CLOUD_ICON_ACCENT : iconOf(tab.id)}
            {named && <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab.label}</span>}
            {isCloud && wyberCloudConnected && (
              <span style={{
                position: 'absolute', top: -3, right: -3, width: 8, height: 8, borderRadius: '50%',
                background: 'var(--app-ok)', border: '1.5px solid var(--bg-surface)',
              }} />
            )}
            {tab.id === 'actions' && showActionsBadge && (
              <span style={{ position: 'absolute', top: -3, right: -3, width: 8, height: 8, borderRadius: '50%', background: 'var(--app-warn)', border: '1.5px solid var(--bg-surface)' }} />
            )}
            {(tab.id === 'suggestions' || tab.id === 'style') && showSuggestionsBadge && (
              <span style={{
                position: 'absolute', top: -3, right: -3, width: 8, height: 8, borderRadius: '50%',
                background: 'var(--brand-accent, var(--app-accent))', border: '1.5px solid var(--bg-surface)',
              }} />
            )}
          </button>
          );
        })}
        <div style={{ flex: 1 }} />
        {onClose && (
          <button type="button" aria-label={t('rpClosePanelTitle')} onClick={onClose} title={t('rpClosePanelTitle')}
            style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ide-text3)', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            ✕
          </button>
        )}
      </div>
      </div>

      {/* Panel content */}
      <div role="region" aria-label={TABS.find(tab => tab.id === active)?.label ?? 'Panel'} style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <PanelHeader
          icon={active === 'database' ? CLOUD_ICON_ACCENT : iconOf(active)}
          title={TABS.find(tab => tab.id === active)?.label ?? ''}
          desc={TABS.find(tab => tab.id === active)?.desc}
        />

        {/* Every panel is error-boundary'd so a crash inside one tab can never
            take down the editor or the live preview (hard rule — a prior
            chatbot widget once broke the preview for days). key=active gives
            each tab its own boundary instance AND retriggers the entrance
            animation on switch. */}
        <div key={active} className="ide-panel-enter" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <ErrorBoundary fallbackMessage={`${t('rpPanelErrorPrefix')} ${TABS.find(tab => tab.id === active)?.label ?? ''} ${t('rpPanelErrorSuffix')}`.trim().replace(/\s+/g, ' ')}>
            {active === 'chat'       && <ChatPanel projectId={projectId} userId={userId} />}
            {active === 'agent'      && <div style={scrollStyle}><AgentMode /></div>}
            {active === 'figma'      && <div style={scrollStyle}><FigmaImportPanel onImport={handleFigmaImport} /></div>}
            {active === 'knowledge'  && <KnowledgePanel projectId={projectId} />}
            {active === 'templates'  && <div style={scrollStyle}><TemplateGallery onClose={() => setActive('chat')} /></div>}
            {active === 'database'   && <div style={{ ...scrollStyle, display: 'flex', flexDirection: 'column' }}><div style={{ padding: '12px 12px 0' }}><AddLogin projectId={projectId || ''} /></div><CloudTab projectId={projectId || ''} /></div>}
            {active === 'security'   && (() => {
              const technical = (
                <>
                  <SecurityBeastPanel projectId={projectId || ''} onSwitchToChat={() => setActive('chat')} />
                  <div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} />
                  {wyberCloudConnected
                    ? <WyberCloudScanPanel projectId={projectId || ''} />
                    : <RlsScanPanel projectId={projectId || ''} />}
                  <div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} />
                  <LaunchReadinessPanel projectId={projectId || ''} />
                  <div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} />
                  <FounderChecklistPanel projectId={projectId || ''} />
                  {view === 'developer' && (
                    <>
                      <div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} />
                      <div style={{ padding: '10px 16px 0', fontSize: 12, fontWeight: 700, color: 'var(--ide-text2)' }}>Deeper security checks</div>
                      <ActionsPanel projectId={projectId || ''} only={['security']} onSwitchToChat={() => setActive('chat')} />
                    </>
                  )}
                </>
              );
              // The plain screen checks Supabase data; a WyberCloud app keeps its own scanner.
              return <div style={scrollStyle}>{view === 'simple' && !wyberCloudConnected
                ? <>{LOOK_CHECK_ON && <LookCheck projectId={projectId || ''} />}<PlainSecurity projectId={projectId || ''} onSwitchToChat={() => setActive('chat')} details={technical} /></>
                : <>{LOOK_CHECK_ON && <LookCheck projectId={projectId || ''} />}{TRUST_PAGE_ON && <TrustLink projectId={projectId || ''} />}{technical}</>}</div>;
            })()}
            {active === 'actions'    && <div style={scrollStyle}><ReadinessPanel />{view === 'developer' && (<><div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} /><div style={{ padding: '10px 16px 0', fontSize: 12, fontWeight: 700, color: 'var(--ide-text2)' }}>Deeper checks</div><ActionsPanel projectId={projectId || ''} only={['ship', 'quality', 'data']} onSwitchToChat={() => setActive('chat')} /></>)}</div>}
            {active === 'style'      && <div style={scrollStyle}><ThemePanel /><div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} /><DesignBlocks /><div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} /><SuggestionsPanel /></div>}
            {active === 'customers'  && (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <div role="group" aria-label={t('rpTabCustomersLabel')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '10px 12px', borderBottom: '1px solid var(--ide-border)', flexShrink: 0 }}>
                  {customerTools.map(tool => (
                    <button key={tool.id} type="button" aria-pressed={customerSection === tool.id} onClick={() => setSection(tool.id as Tab)}
                      style={{ padding: '5px 10px', borderRadius: 999, border: '1px solid var(--ide-border)', background: customerSection === tool.id ? 'var(--accent-glow)' : 'none', color: customerSection === tool.id ? 'var(--accent)' : 'var(--ide-text2)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600 }}>{tool.label}</button>
                  ))}
                </div>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                  {customerSection === 'grow' && <GrowPanel />}
                  {customerSection === 'store' && <><StoreListingPanel projectId={projectId} />{STORE_KIT_ON && <StoreKit projectId={projectId || ''} />}</>}
                  {customerSection === 'social' && <><SocialPanel projectId={projectId} />{AD_PLAN_ON && <AdPlanner />}</>}
                  {customerSection === 'seo' && <><SeoScanPanel projectId={projectId || ''} onSwitchToChat={() => setActive('chat')} /><div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} /><SeoGuide projectId={projectId || ''} /></>}
                  {customerSection === 'feedback' && <FeedbackPanel projectId={projectId || ''} />}
                  <div style={{ height: 1, background: 'var(--ide-border)', margin: '8px 16px' }} />
                  <div style={{ padding: '4px 16px 16px' }}><LaunchKitCard /></div>
                </div>
              </div>
            )}
            {active === 'themes'     && <div style={scrollStyle}><ThemePanel /></div>}
            {active === 'tools'      && <div style={scrollStyle}><BusinessTools projectId={projectId || ''} /></div>}
            {active === 'blocks'     && <div style={scrollStyle}><DesignBlocks /></div>}
            {active === 'suggestions' && <div style={scrollStyle}><SuggestionsPanel onSwitchToChat={() => setActive('chat')} /></div>}
            {active === 'images'     && <div style={scrollStyle}><MediaPanel projectId={projectId} /></div>}
            {active === 'connectors' && <div style={scrollStyle}><ConnectorsPanel projectId={projectId || ''} onSwitchToChat={() => setActive('chat')} /></div>}
            {active === 'payments'   && <div style={scrollStyle}><MoneyHub projectId={projectId || ''} onSwitchToChat={() => setActive('chat')} /></div>}
            {active === 'grow'       && indiaFeatures && <div style={scrollStyle}><GrowPanel /></div>}
            {active === 'store'     && <div style={scrollStyle}><StoreListingPanel projectId={projectId} />{STORE_KIT_ON && <StoreKit projectId={projectId || ''} />}</div>}
            {active === 'social'    && <div style={scrollStyle}><SocialPanel projectId={projectId} />{AD_PLAN_ON && <AdPlanner />}</div>}
            {active === 'seo'       && <div style={scrollStyle}><SeoScanPanel projectId={projectId || ''} onSwitchToChat={() => setActive('chat')} /><div style={{ height: 1, background: 'var(--ide-border)', margin: '4px 16px' }} /><SeoGuide projectId={projectId || ''} /></div>}
            {active === 'analytics'  && <div style={scrollStyle}><InsightsPanel projectId={projectId || ''} /></div>}
            {active === 'feedback'   && <div style={scrollStyle}><FeedbackPanel projectId={projectId || ''} /></div>}
            {active === 'history'    && <div style={scrollStyle}><VersionHistory projectId={projectId || ''} /></div>}
            {active === 'github'     && <div style={scrollStyle}><GitHubPanel projectId={projectId || ''} userId={userId} githubRepo={githubRepo} lastCommitSha={lastCommitSha} /></div>}
            {active === 'cloud'      && <div style={scrollStyle}><div style={{ padding: '12px 12px 0' }}><AddLogin projectId={projectId || ''} /></div><SupabasePanel projectId={projectId || ''} />{DATA_BROWSER_ON && <DataRows projectId={projectId || ''} />}{DATA_BROWSER_ON && DATA_TRY_ON && <TryChange projectId={projectId || ''} />}{APP_FUNCTIONS_ON && <ServerFunctions projectId={projectId || ''} />}{APP_AI_CARD_ON && <AppAiCard projectId={projectId || ''} />}{USER_CONNECTIONS_ON && <UserConnections projectId={projectId || ''} />}</div>}
          </ErrorBoundary>
        </div>
      </div>
    </div>
  );
}
