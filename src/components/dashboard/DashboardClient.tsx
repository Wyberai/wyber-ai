'use client';
import ProjectThumb from './ProjectThumb'
import { useEffect } from 'react';
import { OwnKeySwitch, OWN_KEY_EVENT } from '@/components/OwnKeySwitch';
import { redactText } from '@/lib/redact-secrets';
import { mentionedProject } from '@/lib/companion';
import { companionConfirm, makeCompanion } from '@/lib/make-companion';
import { useViewFromAccount, useViewMode } from '@/lib/view-mode';
import { useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { createClient } from '@/lib/supabase/client';
import { pendingIsStale } from '@/lib/signal/handoff';
import { Profile, Project } from '@/lib/supabase/types';
import { track } from '@/lib/track';
import Link from 'next/link';
import { ReferralCard } from '@/components/shared/ReferralCard';
import { ProjectTypeChooser, type ProjectType } from '@/components/dashboard/ProjectTypeChooser';
import { WebsiteFactsModal } from '@/components/dashboard/WebsiteFactsModal';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { factsSuffix, shouldAskWebsiteFacts } from '@/lib/website-facts';
import { ImportModal } from '@/components/dashboard/ImportModal';
import { DeleteProjectDialog } from '@/components/dashboard/DeleteProjectDialog';
import { ProjectSecurityBadge, type ProjectSecurityInfo } from '@/components/dashboard/ProjectSecurityBadge';
import { SecurityChrome } from '@/components/dashboard/SecurityChrome';
import { WyberLogo } from '@/components/shared/WyberLogo'
import { NotificationBell } from '@/components/shared/NotificationBell';
import { creditsLine } from '@/lib/plans';
import { VoiceBuildButton } from '@/components/voice/VoiceBuildButton';
import { TemplatesShowcase } from '@/components/dashboard/TemplatesShowcase';
import { useT } from '@/lib/i18n/useT';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import { COMMON_STRINGS } from '@/lib/i18n/dict/common';
import { DASHBOARD_STRINGS } from '@/lib/i18n/dict/dashboard';
import { isLocale, LOCALE_SPEECH_CODE } from '@/lib/i18n/locales';
import { WebsiteCreditGate } from '@/components/websites/WebsiteCreditGate';
import { websiteLaunchEstimate } from '@/lib/credits';
import { firstBuildPriceRange, firstBuildPriceText, FIRST_BUILD_PRICE_NOTE } from '@/lib/first-build-price';
import { fetchFreeFirstProject, HOLIDAY_OFFER_LINE } from '@/lib/offers/holiday';
import { PLAN_FACTS, LARGE_PLAN_CREDITS } from '@/lib/plans';

// Deterministic, timezone/locale-independent date label. toLocaleDateString()
// renders differently on the server vs the client (different TZ/locale), which
// caused a hydration mismatch (React #418) on the dashboard. Formatting from UTC
// parts with a fixed month table guarantees server and client produce the same
// string.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(iso?: string | null): string {
  if (!iso) return 'New';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'New';
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

interface Props {
  profile: Profile | null;
  projects: Partial<Project>[];
  securityByProject?: Record<string, ProjectSecurityInfo>;
  /** True when buying domains is switched on: shows "Domains & email" in the sidebar. */
  domainsEnabled?: boolean;
}

// SVG icons — no emojis
const IconHome = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>;
const IconGrid = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>;
const IconClients = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
const IconTemplates = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>;
const IconGlobe = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/></svg>;
const IconSettings = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>;
const IconBolt = () => <svg width="14" height="14" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="var(--app-accent)"/><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/></svg>;
const IconPhone = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>;
const IconZap = () => <svg width="15" height="15" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="var(--app-accent)"/><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/></svg>;
const IconArrowUp = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--app-on-solid)" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5,12 12,5 19,12"/></svg>;
// Workflow / flow-diagram icon (nodes + connectors) — matches the Workflows concept on the marketing site.
const IconWorkflow = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="15" y="9" width="6" height="6" rx="1.5"/><rect x="3" y="15" width="6" height="6" rx="1.5"/><path d="M9 6h3a3 3 0 0 1 3 3M9 18h3a3 3 0 0 0 3-3"/></svg>;
const IconChevronDown = ({ rotated }: { rotated?: boolean }) => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--app-text-3)" strokeWidth="2" style={{ transform: rotated ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}><path d="M6 9l6 6 6-6"/></svg>;
const IconDot = () => <div style={{ width: 6, height: 6, borderRadius: 2, background: 'var(--app-accent)', flexShrink: 0 }} />;
const IconTrash = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="3,6 5,6 21,6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>;
const IconCopy = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>;
const IconEmpty = () => <svg width="40" height="40" viewBox="0 0 48 48" fill="none" stroke="var(--app-text-3)" strokeWidth="1.5" strokeLinecap="round"><rect x="6" y="10" width="36" height="28" rx="4"/><path d="M16 10V6M32 10V6M6 18h36"/></svg>;
const IconDocs = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>;
const IconLearn = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>;
const IconPeople = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>;
const IconAgents = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><path d="M8 15h.01M12 15h.01M16 15h.01"/></svg>;

// Project type badge
const TYPE_META: Record<string, { label: string; color: string }> = {
  app:      { label: 'Web App',  color: 'var(--app-accent)' },
  website:  { label: 'Website',  color: 'var(--app-violet)' },
  saas:     { label: 'SaaS',     color: '#ec4899' },
  mobile:   { label: 'Mobile',   color: 'var(--app-violet)' },
  agent:    { label: 'Agent',    color: 'var(--app-ok)' },
  workflow: { label: 'Workflow', color: 'var(--app-warn)' },
};

function TypeBadge({ type }: { type?: string }) {
  const meta = TYPE_META[type ?? ''] ?? { label: 'Web', color: 'var(--app-accent)' };
  return (
    <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: meta.color, background: `color-mix(in srgb, ${meta.color} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${meta.color} 21%, transparent)`, borderRadius: 4, padding: '2px 6px', lineHeight: 1.4 }}>
      {meta.label}
    </span>
  );
}

const QUICK_PROMPTS_BY_TYPE: Record<'app' | 'mobile' | 'website' | 'saas', string[]> = {
  app: [
    'Build a simple task manager with a to-do list and priority tags',
    'Create a notes app with folders and a search bar',
    'Build a habit tracker with a daily checklist and streak counter',
    'Create a personal budget tracker with income and expense categories',
    'Build a recipe app where I can save and search my favourite meals',
    'Create a link saver app with tags and quick search',
  ],
  mobile: [
    'Build a food delivery app with real-time tracking and payments',
    'Create a fitness tracker with workout plans and progress charts',
    'Build a social app for local community events and meetups',
    'Create a marketplace app to buy and sell secondhand items locally',
    'Build a habit tracker with streaks, reminders, and daily analytics',
    'Create a mobile wallet with spending insights and budget tracking',
  ],
  website: [
    'Build a landing page with email waitlist for my SaaS product',
    'Create a portfolio website with project showcase and contact form',
    'Build an agency site with case studies, team, and pricing sections',
    'Create a product launch page with countdown, features, and waitlist',
    'Build a restaurant website with menu, reservations, and gallery',
    'Create a personal blog with newsletter sign-up and article archive',
  ],
  saas: [
    'Build a B2B analytics dashboard with team workspaces and reports',
    'Create a subscription billing platform with Stripe and usage metering',
    'Build a developer API dashboard with rate limits and usage analytics',
    'Create a multi-tenant CRM with role-based permissions and audit logs',
    'Build an admin panel with user management, roles, and activity feed',
    'Create a project tracking SaaS with billing, teams, and integrations',
  ],
};

// Colors — the same IDE-dark tokens the editor already uses (globals.css),
// not a third ad hoc palette. Keeping these as named constants (rather than
// inlining var(...) everywhere) preserves every call site below unchanged.
const BG = 'var(--bg-base)';
const SIDEBAR_BG = 'var(--bg-surface)';
const BORDER = 'var(--ide-border)';
const TEXT = 'var(--ide-text)';
const MUTED = 'var(--ide-text2)';
const DIM = 'var(--ide-text3)';
const CARD_BG = 'var(--bg-elevated)';
const BRAND = 'var(--accent)';

export function DashboardClient({ profile, projects: initialProjects, securityByProject = {}, domainsEnabled = false }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const { locale, setLocale } = useLocale();
  const t = useT(DASHBOARD_STRINGS);
  const tc = useT(COMMON_STRINGS);
  const { developer } = useViewMode();
  useViewFromAccount();
  const [projects, setProjects] = useState(initialProjects);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | undefined>(undefined);
  // /websites upfront-credit gate (see WebsiteCreditGate).
  const [websiteGate, setWebsiteGate] = useState<{ go: () => void; name: string | null } | null>(null);
  const [factsGate, setFactsGate] = useState<{ prompt: string; nameOverride?: string } | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [buildMode, setBuildMode] = useState<'app' | 'mobile' | 'website' | 'saas'>('app');
  // On their own AI key, building takes no credits, so the price label says that instead of a range. (The route answers 404 while the feature is off.)
  // null until the check has answered, so a price range is never shown first and then swapped for "0 cr".
  const [onOwnKey, setOnOwnKey] = useState<boolean | null>(null);
  const [freeFirst, setFreeFirst] = useState(false);
  useEffect(() => { fetchFreeFirstProject().then(setFreeFirst); }, []);
  useEffect(() => {
    let live = true;
    const check = () => fetch('/api/own-key')
      .then(async r => { if (live) setOnOwnKey(r.ok ? await r.json().then((j: { saved?: boolean; paused?: boolean }) => !!j.saved && !j.paused) : false); })
      .catch(() => { if (live) setOnOwnKey(false); });
    void check();
    const changed = (e: Event) => {
      const now = (e as CustomEvent<{ onOwnKey?: boolean }>).detail?.onOwnKey;
      if (typeof now === 'boolean') setOnOwnKey(now); else void check();
    };
    window.addEventListener(OWN_KEY_EVENT, changed);
    return () => { live = false; window.removeEventListener(OWN_KEY_EVENT, changed); };
  }, []);
  // True when the type chip came from a confirmed voice brief: the chip then wins over keyword guessing, so the type shown is the type built.
  const [voiceLockedType, setVoiceLockedType] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // The empty prompt box cycles through plain-language examples (English only; other languages keep their translated hint).
  const PROMPT_EXAMPLES = ['A tracker for invoices my clients have not paid', 'A booking page for my salon with WhatsApp reminders', 'A stock counter for my shop that warns me before I run out', 'A dashboard for my delivery drivers and their routes', 'A portfolio site that shows my work and takes enquiries'];
  const [phIdx, setPhIdx] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setPhIdx(i => (i + 1) % 5), 3600); return () => window.clearInterval(id); }, []);
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<'all' | 'app' | 'website' | 'saas' | 'mobile'>('all');
  const searchParams = useSearchParams();
  // "Today's ideas" — personalized quick prompts from /api/suggestions.
  // null = still loading (render QUICK_PROMPTS); fail-soft to QUICK_PROMPTS.
  const [suggestions, setSuggestions] = useState<{ title: string; prompt: string }[] | null>(null);

  // profiles.preferred_locale is the cross-device source of truth for a
  // logged-in user — reconcile it into the shared context/cookie once the
  // server-fetched profile is available (a no-op if it already matches).
  useEffect(() => {
    const preferred = (profile as any)?.preferred_locale;
    if (preferred && isLocale(preferred) && preferred !== locale) setLocale(preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(profile as any)?.preferred_locale]);

  useEffect(() => {
    let alive = true;
    fetch('/api/suggestions')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!alive || !data?.suggestions?.length) return;
        setSuggestions(data.suggestions.filter((s: any) => s?.title && s?.prompt));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Reddit conversion events — fire ONLY on the real moments, then strip the
  // marker param so a refresh never double-counts.
  //   SignUp   → only when the auth callback tagged a genuine first signup
  //              (?signup=1). The old code fired for every returning user's
  //              dashboard load, teaching the ad optimizer to chase the wrong
  //              people. Now it's one clean conversion per real account.
  //   Purchase → on return from Dodo checkout (?upgraded=1 / ?topup=1), with
  //              the charged value (?rv=) so campaigns can optimize for revenue.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rdt = (window as any).rdt;
    const fbq = (window as any).fbq;
    const sp = new URLSearchParams(window.location.search);
    let dirty = false;

    if (sp.get('signup') === '1') {
      if (rdt) rdt('track', 'SignUp');
      // Meta CompleteRegistration — same eventID the auth callback sends via
      // CAPI (reg_<userId>), so Meta de-duplicates the browser + server pair.
      if (fbq && profile?.id) fbq('track', 'CompleteRegistration', {}, { eventID: `reg_${profile.id}` });
      track('signup_completed', { provider: 'unknown' });
      sp.delete('signup'); dirty = true;
    }
    if (sp.get('upgraded') === '1' || sp.get('topup') === '1') {
      const value = parseFloat(sp.get('rv') || '0');
      const currency = sp.get('cur') === 'INR' ? 'INR' : 'USD';
      if (rdt) rdt('track', 'Purchase', value > 0 ? { value, currency } : {});
      // Meta Purchase is reported server-side from the Dodo webhook (CAPI) — the
      // only place with the real payment id + amount, and unblockable. Firing it
      // here too (without the payment id) would risk double-counting revenue, so
      // we deliberately don't.
      sp.delete('upgraded'); sp.delete('topup'); sp.delete('rv'); sp.delete('cur'); dirty = true;
    }
    if (dirty) {
      const qs = sp.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }
  }, []);

  // Deep-link: /dashboard?new=app|mobile|agent|workflow → open chooser
  // When ?template= is present for mobile, the type is already known — skip chooser.
  useEffect(() => {
    const newType = searchParams.get('new');
    if (!['app', 'mobile', 'website', 'saas', 'agent', 'workflow'].includes(newType ?? '')) return;

    const templateId = searchParams.get('template');
    if (templateId && newType === 'mobile') {
      // Type is fully known — bypass the chooser and start immediately
      const templatePrompt = sessionStorage.getItem('wyber_mobile_template_prompt') ?? undefined;
      sessionStorage.removeItem('wyber_mobile_template_prompt');
      sessionStorage.removeItem('wyber_mobile_template_title');
      startProject(templatePrompt, 'mobile');
    } else {
      setPendingPrompt(undefined);
      setShowTypePicker(true);
    }
  }, []);

  // Homepage prompt box hand-off: the visitor's idea was stashed in
  // localStorage before signup (survives the OAuth round-trip) — consume it
  // exactly once and turn it into their first project. Key is removed BEFORE
  // starting so a StrictMode double-invoke or reload can't create twice.
  useEffect(() => {
    if (!profile?.id) return;
    let pending: string | null = null;
    let pendingType: string | null = null;
    let pendingLabel: string | null = null;
    let pendingSource: string | null = null;
    let pendingName: string | null = null;
    try {
      pendingSource = localStorage.getItem('wyber-pending-source');
      pendingName = localStorage.getItem('wyber-pending-project-name');
      if (pendingSource) localStorage.removeItem('wyber-pending-source');
      if (pendingName) localStorage.removeItem('wyber-pending-project-name');
      pending = localStorage.getItem('wyber-pending-prompt');
      // A brief saved more than a week ago is dropped instead of silently starting a build (see pendingIsStale).
      const pendingAt = localStorage.getItem('wyber-pending-at');
      if (pendingAt) localStorage.removeItem('wyber-pending-at');
      if (pending && pendingIsStale(pendingAt)) pending = null;
      pendingType = localStorage.getItem('wyber-pending-type');
      pendingLabel = localStorage.getItem('wyber-pending-project-label');
      if (pending) localStorage.removeItem('wyber-pending-prompt');
      if (pendingType) localStorage.removeItem('wyber-pending-type');
      if (pendingLabel) localStorage.removeItem('wyber-pending-project-label');
    } catch { /* storage blocked */ }
    if (pending?.trim()) {
      // Personalized entry points (e.g. /ecommerce) set a project label; combine
      // it with the signed-in user's name so the first project reads "Mark
      // Taylor's Ecommerce Dashboard" instead of a raw prompt slice. Falls back
      // to the email prefix if OAuth didn't supply a display name.
      const person = profile?.full_name?.trim() || profile?.email?.split('@')[0];
      const nameOverride = pendingLabel && person ? `${person}'s ${pendingLabel}` : undefined;
      // Honor the homepage hero's 4-type toggle; fall back to keyword detection.
      const DIRECT_TYPES = ['app', 'mobile', 'website', 'saas'] as const;
      const resolvedType = DIRECT_TYPES.find(t => t === pendingType);
      // /websites builds need the complete-website credits upfront (see
      // WebsiteCreditGate). Short → keep the plan stashed and open the gate.
      if (pendingSource === 'websites' && resolvedType === 'website') {
        const go = () => { setWebsiteGate(null); startProject(pending!.trim(), 'website', pendingName || nameOverride, true); };
        if ((profile?.credits ?? 0) >= websiteLaunchEstimate().min) go();
        else {
          try {
            localStorage.setItem('wyber-pending-prompt', pending);
            localStorage.setItem('wyber-pending-type', 'website');
            localStorage.setItem('wyber-pending-source', 'websites');
            if (pendingName) localStorage.setItem('wyber-pending-project-name', pendingName);
          } catch { /* storage blocked */ }
          setWebsiteGate({ go, name: pendingName });
        }
        return;
      }
      if (resolvedType) startProject(pending.trim(), resolvedType, pendingName || nameOverride);
      else openChooser(pending.trim(), nameOverride);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const requestDelete = (e: React.MouseEvent, id: string, name?: string) => {
    e.preventDefault(); e.stopPropagation();
    setPendingDelete({ id, name: name || 'Untitled' });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setDeletingId(id);
    try {
      const res = await fetch('/api/projects', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: id, userId: profile?.id })
      });
      if (res.ok) setProjects(prev => prev.filter(p => p.id !== id));
    } catch (err) { console.error('Delete failed', err); }
    finally { setDeletingId(null); setPendingDelete(null); }
  };

  const handleRename = async (id: string, name: string) => {
    if (!name.trim()) { setRenamingId(null); return; }
    // Previously an unguarded `await fetch` with no try/catch: a network blip
    // threw past the two lines below, leaving the rename input stuck open and
    // — worse — nothing told the user it didn't save. Retry once, and only
    // apply the optimistic name update if the PATCH actually succeeded, so the
    // dashboard never shows a name that isn't really persisted.
    let ok = false;
    for (const delay of [0, 1500]) {
      if (delay) await new Promise(r => setTimeout(r, delay));
      try {
        const res = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: id, name: name.trim(), userId: profile?.id }) });
        if (res.ok) { ok = true; break; }
      } catch { /* retry */ }
    }
    if (ok) setProjects(prev => prev.map(p => p.id === id ? { ...p, name: name.trim() } : p));
    else console.error('[rename] failed to save project name after retry', id);
    setRenamingId(null);
  };

  const handleDuplicate = async (e: React.MouseEvent, id: string) => {
    e.preventDefault(); e.stopPropagation();
    setDuplicatingId(id);
    const res = await fetch('/api/projects/duplicate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: id, userId: profile?.id }) });
    const data = await res.json();
    if (data?.project) setProjects(prev => [data.project, ...prev]);
    setDuplicatingId(null);
  };

  const credits = profile?.credits ?? 0;
  const plan = profile?.plan ?? 'free';
  const name = profile?.full_name || profile?.email?.split('@')[0] || 'there';
  const BANNER_KEY = 'wy_low_credits_banner_v1';
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(BANNER_KEY) === '1';
  });
  const dismissBanner = () => { setBannerDismissed(true); localStorage.setItem(BANNER_KEY, '1'); };
  const showLowCreditsBanner = plan === 'free' && credits <= 20 && projects.length >= 2 && !bannerDismissed;
  const planStr = plan as string;
  const totalCredits = planStr === 'scale' ? LARGE_PLAN_CREDITS.scale : planStr === 'growth' ? LARGE_PLAN_CREDITS.growth : planStr === 'pro' ? PLAN_FACTS.pro.credits : planStr === 'builder' ? PLAN_FACTS.builder.credits : planStr === 'starter' ? PLAN_FACTS.starter.credits : planStr === 'spark' ? PLAN_FACTS.spark.credits : 50;
  const creditPct = Math.min(100, (credits / totalCredits) * 100);

  const MOBILE_KEYWORDS = /\b(mobile app|ios app|android app|react native|phone app|iphone|smartphone app|expo go|expo sdk|built with expo)\b/i;
  const WEBSITE_KEYWORDS = /\b(landing page|marketing site|marketing website|business website|portfolio site|portfolio website|company site|company website|product website|personal website|blog site|brochure site|one.?page site|one.?page website|coming soon page|event page|restaurant website|agency website)\b/i;
  const SAAS_KEYWORDS = /\b(saas|saas app|saas product|saas platform|subscription app|subscription platform|admin panel|admin dashboard|multi.?tenant|b2b app|b2b platform|api dashboard|developer dashboard|user management|role.?based|rbac)\b/i;

  const detectType = (prompt: string): import('@/components/dashboard/ProjectTypeChooser').ProjectType => {
    // User's explicit tab selection always wins. Only 'app' mode falls back to keyword detection.
    if (buildMode === 'mobile') return 'mobile';
    if (buildMode === 'saas') return 'saas';
    if (buildMode === 'website') return 'website';
    if (voiceLockedType) return 'app';
    // Keyword detection as fallback when user is in default 'app' mode
    if (MOBILE_KEYWORDS.test(prompt)) return 'mobile';
    if (SAAS_KEYWORDS.test(prompt)) return 'saas';
    if (WEBSITE_KEYWORDS.test(prompt)) return 'website';
    return 'app';
  };

  // A typed prompt ALWAYS builds directly — the type picker is only for the
  // empty "+ New Project" path. Short prompts used to fall into the picker
  // (length gate) which read as a wall of coming-soon tiles mid-flow.
  const openChooser = (prompt?: string, nameOverride?: string) => {
    if (prompt) { startProject(prompt, detectType(prompt), nameOverride); return; }
    setPendingPrompt(prompt); setShowTypePicker(true);
  };
  const submitPrompt = () => {
    const p = promptInput.trim();
    if (!p) { openChooser(); return; }
    // "A mobile app for Rane Traders", where Rane Traders is already a project: offer to start from what that project knows.
    const type = detectType(p);
    const known = mentionedProject(p, projects.flatMap(x => (x.id ? [{ id: x.id, name: x.name ?? null }] : [])));
    if (known && (type === 'mobile' || type === 'app' || type === 'website') && window.confirm(companionConfirm(known.name || 'that app', type))) {
      void makeCompanion(known.id, known.name || 'that app', type, redactText(p)).then(problem => { if (problem) setCreateError(problem); });
      return;
    }
    startProject(p, type);
  };
  const startProject = async (typed?: string, type: ProjectType = 'app', nameOverride?: string, skipFacts = false) => {
    if (!profile?.id || creating) return;
    // A key typed into the build box is taken out here, before the project is named or saved with it.
    const prompt = typed === undefined ? undefined : redactText(typed);
    // A typed website brief with no business facts in it: ask once for the four that matter (optional, both buttons build).
    if (!skipFacts && shouldAskWebsiteFacts(prompt, type)) { setFactsGate({ prompt: prompt as string, nameOverride }); return; }
    setCreating(true);
    setCreateError(null);
    try {
      const projectName = nameOverride
        ? nameOverride.slice(0, 60).trim()
        : prompt
        ? prompt.slice(0, 40).trim()
        : 'New Project';
      // framework must track `type`, not a fixed literal — a hardcoded
      // 'react-vite' here meant every 'mobile' project still got seeded
      // with the Vite/web starter (ChatPanel keys its template off
      // `framework`), so the AI ended up building a web app for a project
      // billed and system-prompted as mobile. build-from-template and
      // projects/import already derive this correctly; this was the one
      // creation path that didn't.
      const framework = type === 'mobile' ? 'react-native' : 'react-vite';
      const { data, error } = await supabase
        .from('projects')
        .insert({ name: projectName, framework, user_id: profile.id, initial_prompt: prompt || '', project_type: type })
        .select('id');
      if (error) throw error;
      if (data?.[0]?.id) {
        if (prompt) sessionStorage.setItem(`wyber_prompt_${data[0].id}`, prompt);
        track('project_created', { type, has_prompt: !!prompt, project_count: projects.length + 1 });
        router.push(`/project/${data[0].id}?type=${type}`);
      }
    } catch (err) {
      console.error('Project creation failed:', err);
      setCreateError(t('failedCreateProject'));
      setCreating(false);
    }
  };

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitPrompt();
    }
  };

  const NAV = [
    { label: t('navHome'),        href: '/dashboard', icon: <IconHome />,      view: 'all'     as const },
    { label: 'Web Apps',          href: '/dashboard', icon: <IconGrid />,      view: 'app'     as const },
    { label: 'Websites',          href: '/dashboard', icon: <IconDocs />,      view: 'website' as const },
    { label: 'SaaS',              href: '/dashboard', icon: <IconWorkflow />,  view: 'saas'    as const },
    { label: t('navMobileApps'), href: '/dashboard', icon: <IconPhone />,     view: 'mobile'  as const },
    ...(domainsEnabled ? [{ label: 'Domains & email', href: '/dashboard/domains', icon: <IconGlobe /> }] : []),
    { label: 'Clients',           href: '/clients',   icon: <IconClients /> },
    { label: tc('settings'),     href: '/settings',  icon: <IconSettings /> },
  ];
  const COMING_SOON: { label: string; href: string; icon: React.ReactNode; soon?: boolean }[] = [
  ];

  const visibleProjects = view === 'all'
    ? projects
    : projects.filter(p => (p as any).project_type === view);

  const ACCENT_PALETTE = ['var(--app-accent)','var(--app-violet)','#10b981','var(--app-warn)','var(--app-bad)'];
  const accentFor = (n?: string) => ACCENT_PALETTE[Math.abs((n?.charCodeAt(0) ?? 0) % ACCENT_PALETTE.length)];

  return (
    <div className="sg-dash" style={{ display: 'flex', height: '100vh', background: BG, color: TEXT, fontFamily: 'var(--font-sans)' }}>

      {/* Mobile top bar */}
      {isMobile && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 52, background: SIDEBAR_BG, borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 12, zIndex: 50, flexShrink: 0 }}>
          <button onClick={() => setSidebarOpen(v => !v)} aria-label={t('openMenuAria')}
            style={{ background: 'none', border: 'none', color: TEXT, cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </button>
          <WyberLogo markSize={22} wordmarkSize={13} />
          <div style={{ marginLeft: "auto" }}><ThemeToggle size={32} /></div>
        </div>
      )}

      {/* Mobile bottom nav */}
      {isMobile && (
        <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, height: 56, background: SIDEBAR_BG, borderTop: `1px solid ${BORDER}`, display: 'flex', alignItems: 'stretch', zIndex: 50 }}>
          {[
            { label: t('navHome'),    href: '/dashboard',   icon: <IconHome /> },
            { label: t('buildLabel'),   href: '/gallery',     icon: <IconTemplates /> },
          ].map(item => (
            <Link key={item.label} href={item.href} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, color: MUTED, textDecoration: 'none', fontSize: 12, fontWeight: 600 }}>
              {item.icon}
              {item.label}
            </Link>
          ))}
          <button onClick={() => setSidebarOpen(v => !v)} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, background: 'none', border: 'none', color: MUTED, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            {t('moreLabel')}
          </button>
        </div>
      )}

      {/* Mobile sidebar backdrop */}
      {isMobile && sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'color-mix(in srgb, var(--app-bg) 55%, transparent)', zIndex: 100, backdropFilter: 'blur(2px)' }} />
      )}

      {/* Sidebar */}
      <aside style={{
        width: 248, height: '100vh', background: SIDEBAR_BG, borderRight: `1px solid ${BORDER}`,
        display: 'flex', flexDirection: 'column', flexShrink: 0,
        position: isMobile ? 'fixed' : 'sticky', top: 0, left: 0,
        transform: isMobile ? (sidebarOpen ? 'translateX(0)' : 'translateX(-100%)') : 'none',
        transition: 'transform 0.25s ease',
        zIndex: isMobile ? 101 : 'auto' as any,
        overflowY: 'auto',
      }}>
        {/* Logo */}
        <div style={{ padding: '22px 14px 16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <WyberLogo markSize={24} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ThemeToggle size={30} /><NotificationBell /></div>
        </div>

        {/* User row */}
        <button onClick={() => setSidebarExpanded(v => !v)}
          style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 14px', border: 'none', background: 'transparent', color: TEXT, cursor: 'pointer', width: '100%', textAlign: 'left', borderBottom: `1px solid ${BORDER}` }}>
          <div style={{ width: 26, height: 26, borderRadius: 8, background: 'var(--app-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: 'var(--app-on-solid)', flexShrink: 0 }}>
            {name[0]?.toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
            <div style={{ fontSize: 12, color: DIM, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{plan} {t('planSuffix')}</div>
          </div>
          <IconChevronDown rotated={sidebarExpanded} />
        </button>

        {/* Credits panel */}
        {sidebarExpanded && (
          <div style={{ padding: '10px 14px', borderBottom: `1px solid ${BORDER}`, background: 'color-mix(in srgb, var(--app-text) 2%, transparent)' }}>
            <div style={{ fontSize: 12, color: MUTED, marginBottom: 8 }}>{t('creditsLabel')}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{credits} {t('creditsLeftShort')}</span>
              <Link href="/settings?tab=billing" style={{ fontSize: 12, color: BRAND, textDecoration: 'none', fontWeight: 600 }}>{t('addCredits')}</Link>
            </div>
            <div style={{ height: 4, borderRadius: 9999, background: BORDER }}>
              <div style={{ height: '100%', borderRadius: 9999, background: creditPct < 20 ? 'var(--app-bad)' : BRAND, width: creditPct + '%', transition: 'width 0.5s ease' }} />
            </div>
            {credits < 10 && <div style={{ fontSize: 12, color: 'var(--app-bad)', marginTop: 6, fontWeight: 600 }}>{t('lowCreditsWarning')}</div>}
          </div>
        )}

        {/* Nav */}
        <nav style={{ padding: '8px', flex: 1, overflow: 'auto' }}>
          {/* Unfinished products are listed only in Developer mode. */}
          {NAV.filter((n: any) => developer || !n.soon).map((n: any) => {
            const isActive = n.view !== undefined && n.view === view;
            const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 9, padding: '10px 12px', borderRadius: 12, color: isActive ? TEXT : MUTED, fontSize: 14, fontWeight: isActive ? 600 : 500, textDecoration: 'none', marginBottom: 1, opacity: n.soon ? 0.6 : 1, width: '100%', border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' };
            // View-switcher items (Home / Web Apps / Mobile Apps) filter the grid in-place.
            if (n.view !== undefined) {
              return (
                <button key={n.label} className="dash-nav-row" data-active={isActive} style={rowStyle}
                  onClick={() => { setView(n.view); if (isMobile) setSidebarOpen(false); }}>
                  {n.icon}{n.label}
                </button>
              );
            }
            return (
              <Link key={n.label} href={n.soon ? '/coming-soon?product=' + encodeURIComponent(n.label) : n.href}
                className="dash-nav-row" data-active={isActive} style={rowStyle}>
                {n.icon}{n.label}
                {n.soon && <span style={{ fontSize: 12, fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: 'rgba(139,92,246,0.15)', color: 'var(--app-violet)', marginLeft: 'auto' }}>{t('soonBadge')}</span>}
              </Link>
            );
          })}

          {developer && COMING_SOON.length > 0 && (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${BORDER}` }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '4px 10px 5px' }}>{tc('comingSoon')}</div>
              {COMING_SOON.map((n: any) => (
                <Link key={n.label} href={'/coming-soon?product=' + encodeURIComponent(n.label)}
                  style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 10px', borderRadius: 8, color: DIM, fontSize: 12, fontWeight: 400, textDecoration: 'none', marginBottom: 1, opacity: 0.6 }}>
                  {n.icon}{n.label}
                </Link>
              ))}
            </div>
          )}

          {projects.length > 0 && <>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '12px 10px 5px' }}>{t('recentLabel')}</div>
            {projects.slice(0, 4).map(p => (
              <Link key={p.id} href={`/project/${p.id}`} prefetch={false} className="dash-recent-link"
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 7, color: DIM, fontSize: 12, textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 1 }}>
                <IconDot />
                {p.name || tc('untitled')}
              </Link>
            ))}
          </>}
        </nav>

        <SecurityChrome securityByProject={securityByProject} />

        <ReferralCard />

        {plan === 'free' && (
          <div style={{ padding: '10px', borderTop: `1px solid ${BORDER}` }}>
            <Link href="/pricing" className="dash-upgrade-card"
              onClick={() => track('dashboard_sidebar_upgrade_clicked')}
              style={{ display: 'block', padding: '11px 13px', borderRadius: 10, background: 'linear-gradient(135deg,rgba(14,165,233,0.14),rgba(124,58,237,0.1))', border: '1px solid rgba(14,165,233,0.3)', textDecoration: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--app-text)', whiteSpace: 'nowrap' }}>Go Annual · save 20%</div>
                <span style={{ fontSize: 12, fontWeight: 800, padding: '2px 7px', borderRadius: 20, background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.25)', color: 'var(--app-ok)', whiteSpace: 'nowrap' }}>BEST VALUE</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--app-text-3)' }}>{PLAN_FACTS.starter.credits} credits/mo · 2 months free</div>
            </Link>
          </div>
        )}
      </aside>

      {/* Main */}
      <main style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', marginTop: isMobile ? 52 : 0, paddingBottom: isMobile ? 56 : 0, width: isMobile ? '100%' : undefined }}>

        {showLowCreditsBanner && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 18px', background: 'linear-gradient(90deg, rgba(245,158,11,0.12), rgba(239,68,68,0.08))', borderBottom: '1px solid rgba(245,158,11,0.25)', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 16 }}>⚡</span>
              <div>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--app-text)' }}>You&apos;re almost out of credits. </span>
                <span style={{ fontSize: 13, color: 'var(--app-text-2)' }}>You have {credits} credits left. Annual plan = {PLAN_FACTS.starter.credits}/mo + 2 months free — pays for itself in one build.</span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <Link
                href="/pricing"
                onClick={() => track('dashboard_low_credits_banner_annual_clicked')}
                style={{ fontSize: 12, fontWeight: 700, padding: '6px 14px', borderRadius: 7, background: 'var(--app-accent)', color: 'var(--app-on-solid)', textDecoration: 'none', whiteSpace: 'nowrap' }}
              >
                Get Annual Plan →
              </Link>
              <button onClick={dismissBanner} style={{ background: 'none', border: 'none', color: 'var(--app-text-3)', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 2 }}>×</button>
            </div>
          </div>
        )}

        {/* Hero / prompt area — single-hue sky glow + noise texture. No sky→purple
            gradient: globals.css bans that exact family brand-wide ("the canonical
            AI-generated site tell in 2026"), and the dashboard was breaking its own rule. */}
        <div className="dash-hero" style={{ position: 'relative', minHeight: isMobile ? 280 : 400, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: isMobile ? '36px 16px 24px' : '64px 32px 44px', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 70% 55% at 50% 30%, color-mix(in srgb, var(--app-accent) 16%, transparent) 0%, transparent 65%)`, pointerEvents: 'none' }} />
          
          <h1 className="dash-h1">
            {(() => { const first = name.split(' ')[0] || ''; const s = t('whatBuildingHeading').replace('{name}', '\u0001'); const [a, b] = s.split('\u0001'); return b === undefined ? s : <>{a}<span className="dash-h1-name">{first}</span>{b}</>; })()}
          </h1>
          <p className="dash-sub">Describe it in plain words. You will see it running in minutes.</p>

          <AnimatePresence>
            {createError && (
              <motion.div
                initial={{ opacity: 0, y: -6, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                style={{ width: '100%', maxWidth: 640, zIndex: 1, position: 'relative', marginBottom: 14, overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 9, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', fontSize: 13, color: 'var(--app-bad)' }}>
                  <span style={{ flex: 1 }}>{createError}</span>
                  <button onClick={() => setCreateError(null)} style={{ background: 'none', border: 'none', color: 'var(--app-bad)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 0 }}>&times;</button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div data-tour="build" style={{ width: '100%', maxWidth: 780, zIndex: 1, position: 'relative' }}>
            <div style={{ background: 'color-mix(in srgb, var(--app-raised) 90%, transparent)', backdropFilter: 'blur(20px)', border: `1px solid ${BORDER}`, borderRadius: 26, overflow: 'hidden', boxShadow: '0 8px 40px color-mix(in srgb, var(--app-bg) 50%, transparent)' }}>
              <textarea ref={textareaRef} value={promptInput} aria-label={t('promptPlaceholder')} onChange={e => setPromptInput(e.target.value)} onKeyDown={handleKeyDown}
                placeholder={locale === 'en' ? PROMPT_EXAMPLES[phIdx] : t('promptPlaceholder')} rows={3}
                style={{ width: '100%', padding: '24px 26px 14px', border: 'none', background: 'transparent', color: TEXT, fontSize: 18, fontFamily: 'inherit', resize: 'none', outline: 'none', lineHeight: 1.55 }} />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', padding: '10px 14px 14px', gap: 10, borderTop: `1px solid ${BORDER}` }}>
                {/* On mobile this card clips overflow (see the wrapping div above),
                    and this whole toolbar row is wider than a phone screen — with
                    justify-content:flex-end + marginRight:auto pushing this picker
                    left, IT was the thing getting clipped off, taking Web App and
                    Mobile with it and leaving no way to scroll back to them. Full
                    width + its own scroll box on mobile keeps every option reachable. */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '3px 4px', borderRadius: 8, background: 'color-mix(in srgb, var(--app-text) 5%, transparent)', border: `1px solid ${BORDER}`, marginRight: isMobile ? undefined : 'auto', width: isMobile ? '100%' : undefined, ...(isMobile ? { display: 'grid', gridTemplateColumns: '1fr 1fr' } : {}), flexShrink: 0 }}>
                  {([
                    { mode: 'app' as const, label: t('webAppLabel'), color: 'var(--app-accent)', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg> },
                    { mode: 'mobile' as const, label: t('mobileAppLabel'), color: 'var(--app-warn)', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg> },
                    { mode: 'website' as const, label: t('websiteLabel'), color: 'var(--app-violet)', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><rect x="2" y="3" width="20" height="18" rx="2"/><path d="M2 9h20"/><path d="M7 3v6"/></svg> },
                    { mode: 'saas' as const, label: t('saasLabel'), color: '#ec4899', icon: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><rect x="2" y="3" width="7" height="18" rx="1.5"/><rect x="12" y="3" width="10" height="8" rx="1.5"/><rect x="12" y="14" width="10" height="7" rx="1.5"/></svg> },
                  ]).map(({ mode, label, color, icon }) => (
                    <button key={mode} onClick={() => { setBuildMode(mode); setVoiceLockedType(false); }} aria-pressed={buildMode === mode}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, border: buildMode === mode ? `1px solid color-mix(in srgb, ${color} 45%, transparent)` : '1px solid transparent', background: buildMode === mode ? `color-mix(in srgb, ${color} 9%, transparent)` : 'transparent', color: buildMode === mode ? `color-mix(in srgb, ${color} 70%, var(--app-text))` : 'var(--app-text-2)', fontSize: 12, fontWeight: 650, cursor: 'pointer', transition: 'all 0.15s', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>
                <span style={{ fontSize: 12, color: credits <= 10 ? 'var(--app-bad)' : 'var(--app-text-3)', fontWeight: credits <= 10 ? 600 : 400 }}>{credits} {t('creditsWord')}</span>
                {freeFirst
                  ? <span title={HOLIDAY_OFFER_LINE} data-testid="holiday-free-build" style={{ fontSize: 12, fontWeight: 600, color: 'var(--app-accent)' }}>First project free to build until 5 January</span>
                  : onOwnKey === false && credits < firstBuildPriceRange(buildMode).low
                  ? <Link href="/pricing" title={FIRST_BUILD_PRICE_NOTE} data-testid="build-short-of-credits" style={{ fontSize: 12, fontWeight: 600, color: 'var(--app-warn)' }}>A first build takes {firstBuildPriceText(buildMode)}. Add credits</Link>
                  : <span title={FIRST_BUILD_PRICE_NOTE} style={{ fontSize: 12, color: 'var(--app-text-3)', whiteSpace: 'nowrap' }}>{onOwnKey === null ? '' : onOwnKey ? 'On your own key: 0 cr' : firstBuildPriceText(buildMode)} {isMobile ? '' : onOwnKey === null ? '' : '·'} {isMobile ? '' : t('enterToBuild')}</span>}
                <OwnKeySwitch />
                <VoiceBuildButton size={26} surface="dashboard" disabled={creating}
                  onConfirm={({ prompt, type }) => { setPromptInput(prev => (prev.trim() ? prev.trim() + ' ' + prompt : prompt)); setBuildMode(type); setVoiceLockedType(true); textareaRef.current?.focus(); track('dashboard_voice_used', { length: prompt.length, type }); }} />
                <button type="button" aria-label="Start building" onClick={submitPrompt} disabled={creating}
                  style={{ width: 46, height: 46, borderRadius: 15, border: 'none', background: creating ? '#162231' : BRAND, color: 'var(--app-on-solid)', cursor: creating ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s' }}>
                  {creating
                    ? <div style={{ width: 14, height: 14, border: '2px solid color-mix(in srgb, var(--app-text) 30%, transparent)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                    : <IconArrowUp />
                  }
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: isMobile ? undefined : 'wrap', flexDirection: isMobile ? 'column' : 'row', justifyContent: isMobile ? undefined : 'center', alignItems: isMobile ? 'stretch' : undefined }}>
              {(suggestions
                ? suggestions.slice(0, isMobile ? 3 : 4).map(s => ({ key: s.prompt, label: s.title, prompt: s.prompt }))
                : (QUICK_PROMPTS_BY_TYPE[buildMode]).slice(0, isMobile ? 3 : 4).map(p => ({ key: p, label: p.replace('Build a ', '').replace('Create a ', ''), prompt: p }))
              ).map(c => (
                <button key={c.key} className="dash-chip" onClick={() => { setPromptInput(c.prompt); textareaRef.current?.focus() }}
                  title={c.prompt}
                  style={{ padding: isMobile ? '9px 16px' : '8px 17px', borderRadius: 999, border: `1px solid ${BORDER}`, background: 'color-mix(in srgb, var(--app-text) 3%, transparent)', color: DIM, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {suggestions ? <>✦ {c.label}</> : c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Projects + Templates */}
        <div className="dash-body" style={{ flex: 1, padding: isMobile ? '18px 14px' : '36px 44px', overflowY: 'auto' }}>
          {visibleProjects.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <h2 style={{ fontSize: isMobile ? 21 : 26, fontWeight: 640, letterSpacing: '-0.035em', whiteSpace: 'nowrap' }}>
                  {view === 'app' ? 'Web Apps' : view === 'website' ? 'Websites' : view === 'saas' ? 'SaaS Projects' : view === 'mobile' ? t('mobileAppsHeading') : t('myProjectsHeading')}
                </h2>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => setShowImport(true)}
                    style={{ padding: '7px 14px', borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17,8 12,3 7,8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    {t('importBtn')}
                  </button>
                  <button onClick={() => {
                    if (view === 'mobile') startProject(undefined, 'mobile');
                    else if (view === 'website') startProject(undefined, 'website');
                    else if (view === 'saas') startProject(undefined, 'saas');
                    else if (view === 'app') startProject(undefined, 'app');
                    else openChooser();
                  }} disabled={creating}
                    className="app-btn">
                    {view === 'mobile' ? t('newMobileAppBtn') : view === 'website' ? 'New Website' : view === 'saas' ? 'New SaaS' : view === 'app' ? 'New Web App' : t('newProjectBtn')}
                  </button>
                </div>
              </div>

              <motion.div layout style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(300px, 1fr))', gap: 22 }}>
                {visibleProjects.slice(0, 11).map(p => (
                  <motion.div key={p.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  <Link href={`/project/${p.id}`} prefetch={false} style={{ textDecoration: 'none' }}>
                    <div className="dash-project-card" style={{ height: 252, borderRadius: 22, border: `1px solid ${BORDER}`, background: CARD_BG, overflow: 'hidden', cursor: 'pointer', position: 'relative' }}>

                      {/* Action buttons */}
                      {p.id && <>
                        <button type="button" className="wy-tap" aria-label={`${tc('delete')} ${p.name || ''}`.trim()} onClick={e => requestDelete(e, p.id!, p.name)} disabled={deletingId === p.id} title={tc('delete')}
                          style={{ position: 'absolute', top: 7, right: 7, zIndex: 10, width: 32, height: 32, borderRadius: 6, border: `1px solid ${BORDER}`, background: 'color-mix(in srgb, var(--app-raised) 85%, transparent)', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
                          {deletingId === p.id ? <div style={{ width: 10, height: 10, border: '1.5px solid color-mix(in srgb, var(--app-text) 30%, transparent)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} /> : <IconTrash />}
                        </button>
                        <button type="button" className="wy-tap" aria-label={`${tc('duplicate')} ${p.name || ''}`.trim()} onClick={e => handleDuplicate(e, p.id!)} disabled={duplicatingId === p.id} title={tc('duplicate')}
                          style={{ position: 'absolute', top: 7, right: 52, zIndex: 10, width: 32, height: 32, borderRadius: 6, border: `1px solid ${BORDER}`, background: 'color-mix(in srgb, var(--app-raised) 85%, transparent)', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
                          {duplicatingId === p.id ? <div style={{ width: 10, height: 10, border: '1.5px solid color-mix(in srgb, var(--app-text) 30%, transparent)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} /> : <IconCopy />}
                        </button>
                      </>}

                      {/* Thumbnail */}
                      <div style={{ height: 168, position: 'relative', overflow: 'hidden', background: `linear-gradient(135deg, ${accentFor(p.name)}18, color-mix(in srgb, var(--app-raised) 90%, transparent))` }}>
                        {(() => {
                          const letter = (
                            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.6 }}>
                              <span aria-hidden style={{ fontSize: 40, fontWeight: 800, color: accentFor(p.name) }}>{(p.name || '?').trim().charAt(0).toUpperCase()}</span>
                            </div>
                          )
                          if (p.id && (p as any).project_type !== 'mobile') return <ProjectThumb id={p.id} updatedAt={(p as any).updated_at} thumbnailUrl={(p as any).thumbnail_url} fallback={letter} />
                          return (p as any).thumbnail_url
                            ? <img src={(p as any).thumbnail_url} alt={p.name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : letter
                        })()}
                      </div>

                      {/* Footer */}
                      <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          {renamingId === p.id && p.id ? (
                            <input autoFocus defaultValue={p.name || ''} onBlur={e => handleRename(p.id!, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleRename(p.id!, (e.target as HTMLInputElement).value); if (e.key === 'Escape') setRenamingId(null); }} onClick={e => e.preventDefault()} style={{ fontSize: 12, fontWeight: 600, color: TEXT, background: 'color-mix(in srgb, var(--app-text) 8%, transparent)', border: `1px solid rgba(14,165,233,0.5)`, borderRadius: 4, padding: '1px 5px', flex: 1, outline: 'none', fontFamily: 'inherit' }} />
                          ) : (
                            <div onDoubleClick={e => { e.preventDefault(); e.stopPropagation(); if (p.id) setRenamingId(p.id); }} style={{ fontSize: 16, fontWeight: 620, letterSpacing: '-0.015em', color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{p.name || tc('untitled')}</div>
                          )}
                          <TypeBadge type={(p as any).project_type} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, color: DIM, flex: 1 }}>{developer ? `${p.framework || 'react'} · ` : ''}{fmtDate(p.updated_at)}</span>
                          {p.id && <ProjectSecurityBadge info={securityByProject[p.id]} />}
                        </div>
                      </div>
                    </div>
                  </Link>
                  </motion.div>
                ))}
              </motion.div>
            </>
          ) : view !== 'all' ? (
            /* Filtered view (Web/Mobile) with no matching projects — no templates, just a build CTA */
            <div style={{ textAlign: 'center', paddingTop: 40, paddingBottom: 8, color: DIM }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                {view === 'mobile' ? <IconPhone /> : view === 'saas' ? <IconWorkflow /> : view === 'website' ? <IconDocs /> : <IconGrid />}
              </div>
              <div style={{ fontSize: 18, fontWeight: 700, color: TEXT, marginBottom: 8 }}>
                {view === 'mobile' ? t('dashboardEmptyMobileTitle') : view === 'website' ? 'No websites yet' : view === 'saas' ? 'No SaaS projects yet' : t('dashboardEmptyWebTitle')}
              </div>
              <div style={{ fontSize: 14, marginBottom: 16 }}>
                {view === 'mobile' ? t('mobileEmptyDesc') : view === 'website' ? 'Describe your landing page or marketing site and it\'ll be ready in minutes.' : view === 'saas' ? 'Describe your SaaS product — auth, billing, team management generated from scratch.' : t('webEmptyDesc')}
              </div>
              <button onClick={() => {
                if (view === 'mobile') startProject(undefined, 'mobile');
                else if (view === 'website') startProject(undefined, 'website');
                else if (view === 'saas') startProject(undefined, 'saas');
                else if (view === 'app') startProject(undefined, 'app');
                else openChooser();
              }} disabled={creating}
                style={{ padding: '9px 20px', borderRadius: 8, border: 'none', background: BRAND, color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, cursor: creating ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
                {creating ? 'Creating your project…' : view === 'mobile' ? t('buildMobileAppBtn') : view === 'website' ? 'Build a Website' : view === 'saas' ? 'Build a SaaS' : view === 'app' ? 'Build a Web App' : t('newProjectBtn')}
              </button>
            </div>
          ) : (
            <>
              <div style={{ textAlign: 'center', paddingTop: 32, paddingBottom: 4, color: DIM }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: TEXT, marginBottom: 6 }}>{t('noProjectsYetTitle')}</div>
                <div style={{ fontSize: 14, marginBottom: 20 }}>{t('noProjectsYetDesc')}</div>
              </div>
              <TemplatesShowcase userId={profile?.id} />
              <div style={{ textAlign: 'center', marginTop: 16, paddingBottom: 8 }}>
                <button onClick={() => setShowImport(true)}
                  style={{ padding: '7px 16px', borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17,8 12,3 7,8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                  {t('importExistingBtn')}
                </button>
              </div>
            </>
          )}
        </div>
      </main>

      <style>{`
        
        @keyframes spin { from{transform:rotate(0)} to{transform:rotate(360deg)} }
      `}</style>
      {websiteGate && (
        <WebsiteCreditGate
          have={profile?.credits ?? 0}
          currency={(profile as (typeof profile & { country?: string | null }))?.country === 'IN' ? 'INR' : 'USD'}
          businessName={websiteGate.name}
          onReady={() => { try { ['wyber-pending-prompt', 'wyber-pending-type', 'wyber-pending-source', 'wyber-pending-project-name'].forEach(k => localStorage.removeItem(k)); } catch { /* */ } websiteGate.go(); }}
          onCancel={() => { try { ['wyber-pending-prompt', 'wyber-pending-type', 'wyber-pending-source', 'wyber-pending-project-name'].forEach(k => localStorage.removeItem(k)); } catch { /* */ } setWebsiteGate(null); }}
        />
      )}
      <WebsiteFactsModal
        open={!!factsGate}
        busy={creating}
        onSkip={() => { const g = factsGate; setFactsGate(null); if (g) startProject(g.prompt, 'website', g.nameOverride, true); }}
        onBuild={(facts) => {
          const g = factsGate; setFactsGate(null);
          if (g) startProject(g.prompt + factsSuffix(facts), 'website', facts.name.trim() ? facts.name.trim() : g.nameOverride, true);
        }}
      />
      <ProjectTypeChooser
        open={showTypePicker}
        onClose={() => setShowTypePicker(false)}
        onPick={(type) => { setShowTypePicker(false); startProject(pendingPrompt, type); }}
      />
      <ImportModal open={showImport} onClose={() => setShowImport(false)} />
      <DeleteProjectDialog
        open={!!pendingDelete}
        projectName={pendingDelete?.name}
        deleting={!!deletingId}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
