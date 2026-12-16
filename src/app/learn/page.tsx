'use client'
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Navbar } from '@/components/shared/Navbar'
import { Footer } from '@/components/shared/Footer'
import { createClient } from '@/lib/supabase/client'

// ── Types ───────────────────────────────────────────────────────────────────
interface Step {
  id: string
  title: string
  description: string
  prompt: string | null
  builderLink: string
  builderLabel: string
}
interface Track {
  id: string
  title: string
  color: string
  accent: string
  icon: React.ReactNode
  tagline: string
  steps: Step[]
}

// ── Icons ────────────────────────────────────────────────────────────────────
const IconWeb = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>
  </svg>
)
const IconPhone = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>
  </svg>
)
const IconAgent = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/><path d="M16 3.13a4 4 0 010 7.75"/><path d="M21 20c0-3-1.8-5.4-4-6.4"/>
  </svg>
)
const IconFlow = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 4h4v4H5zM15 16h4v4h-4z"/>
    <path d="M9 6h3a3 3 0 013 3v6a3 3 0 003 3"/>
    <path d="M9 6a3 3 0 00-3 3v2"/>
  </svg>
)
const IconEmployee = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/>
  </svg>
)
const IconCheck = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
)
const IconCopy = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
  </svg>
)
const IconArrow = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M5 12h14M12 5l7 7-7 7"/>
  </svg>
)
const IconStar = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="none">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
)
const IconDownload = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
)

// ── Track data ────────────────────────────────────────────────────────────────
const TRACKS: Track[] = [
  {
    id: 'web',
    title: 'Web Apps',
    color: 'var(--app-accent)',
    accent: 'rgba(14,165,233,0.12)',
    icon: <IconWeb />,
    tagline: 'Build, iterate, and ship production-ready web apps in plain English.',
    steps: [
      {
        id: 'web-0',
        title: 'Build your first app',
        description: 'Describe what you want and Wyber generates every file, component, and realistic data record in a single pass. No scaffolding, no boilerplate.',
        prompt: 'Build a CRM dashboard with a leads table, pipeline columns (New → Contacted → Qualified → Closed Won / Lost), and four KPI cards showing total pipeline value, win rate, average deal size, and monthly revenue.',
        builderLink: '/dashboard?new=app',
        builderLabel: 'Open Web Builder',
      },
      {
        id: 'web-1',
        title: 'Iterate in chat',
        description: 'Follow-up messages refine only what changed — no full rebuild. Wyber uses precise diffs so your work accumulates instead of resetting.',
        prompt: 'Add a slide-out "Add Lead" drawer with fields for name, company, email, deal size, close date, and stage. Open it from the top-right button. Validate the email field.',
        builderLink: '/dashboard',
        builderLabel: 'Open your project',
      },
      {
        id: 'web-2',
        title: 'Click-to-edit any element',
        description: 'Click anything in the live preview to select it, then describe the change. No selector hunting. No CSS spelunking.',
        prompt: 'Change the sidebar nav so the active item shows a 2px left accent bar in the brand color instead of a background fill. Add a subtle hover state to inactive items.',
        builderLink: '/dashboard',
        builderLabel: 'Open your project',
      },
      {
        id: 'web-3',
        title: 'Connect a real database',
        description: 'Paste your Supabase URL and anon key in Settings → Connectors. Wyber rewrites the app to use live auth, RLS-scoped queries, and real data.',
        prompt: 'Connect my Supabase project so leads are stored in a database table, each user only sees their own leads, and new leads added in the modal save immediately.',
        builderLink: '/settings?tab=connectors',
        builderLabel: 'Connect Supabase',
      },
      {
        id: 'web-4',
        title: 'Deploy to a live URL',
        description: 'One click publishes to Vercel. Your app gets a free wyberai.com/app/ link in minutes. Connect a custom domain any time.',
        prompt: null,
        builderLink: '/dashboard',
        builderLabel: 'Open your project → Deploy',
      },
    ],
  },
  {
    id: 'mobile',
    title: 'Mobile Apps',
    color: 'var(--app-violet)',
    accent: 'rgba(139,92,246,0.12)',
    icon: <IconPhone />,
    tagline: 'Generate full React Native apps that run on iOS and Android via Expo.',
    steps: [
      {
        id: 'mobile-0',
        title: 'Build your first mobile app',
        description: 'Wyber generates a complete React Native + Expo project — screens, navigation, components, and realistic data — ready to run on your device.',
        prompt: 'Build a fitness tracker app with a Home screen showing today\'s workout, a History screen with a weekly chart, and a Profile screen with streak count and total workouts. Use a bottom tab navigator.',
        builderLink: '/dashboard?new=mobile',
        builderLabel: 'Open Mobile Builder',
      },
      {
        id: 'mobile-1',
        title: 'Add screens and navigation',
        description: 'Describe new screens in plain English. Wyber adds them with proper navigation wiring — no react-navigation boilerplate to write.',
        prompt: 'Add a Workout Detail screen that shows sets, reps, and weight for each exercise. Link it from the Home screen when you tap a workout card.',
        builderLink: '/dashboard',
        builderLabel: 'Open your project',
      },
      {
        id: 'mobile-2',
        title: 'Preview on a real device',
        description: 'Scan the Expo QR code in your project to load the app on your iPhone or Android phone instantly. No Xcode or Android Studio required.',
        prompt: 'Add haptic feedback on the "Complete Workout" button and a confetti animation when a 7-day streak is hit.',
        builderLink: '/dashboard',
        builderLabel: 'Open your project → Preview',
      },
      {
        id: 'mobile-3',
        title: 'Export to Expo / App Store',
        description: 'Export the full source code as a zip. Open it in Expo Go or run `npx expo start`. Submit to the App Store with EAS Build.',
        prompt: null,
        builderLink: '/dashboard',
        builderLabel: 'Open your project → Export',
      },
    ],
  },
]

// ── Progress helpers ──────────────────────────────────────────────────────────
const LS_KEY = 'wyber_learn_progress'

interface Progress {
  completedSteps: string[]
  completedTracks: string[]
  certificateAt: string | null
  userName: string | null
}

function loadLocal(): Progress {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return { completedSteps: [], completedTracks: [], certificateAt: null, userName: null }
}

function saveLocal(p: Progress) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(p)) } catch {}
}

// ── Copy button component ─────────────────────────────────────────────────────
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button
      onClick={copy}
      aria-label={copied ? 'Copied' : 'Copy prompt'}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 5,
        padding: '5px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer',
        border: `1px solid ${copied ? 'rgba(16,185,129,0.4)' : 'color-mix(in srgb, var(--app-text) 12%, transparent)'}`,
        background: copied ? 'rgba(16,185,129,0.1)' : 'color-mix(in srgb, var(--app-text) 5%, transparent)',
        color: copied ? '#10b981' : 'var(--text3, var(--app-text-3))',
        transition: 'all 0.15s',
        fontFamily: 'inherit',
      }}
    >
      <IconCopy />
      {copied ? 'Copied!' : 'Copy prompt'}
    </button>
  )
}

// ── Certificate card ──────────────────────────────────────────────────────────
function CertificateCard({ name, date }: { name: string; date: string }) {
  const shareText = encodeURIComponent(`I just earned my Wyber Certified — web and mobile app certificate 🎓\n\nI can now build and ship web apps and mobile apps in plain English with @wyberai.\n\nwww.wyberai.com/learn`)
  const twitterUrl = `https://twitter.com/intent/tweet?text=${shareText}`
  const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://wyberai.com/learn')}&summary=${shareText}`
  const ogUrl = `/api/og/certificate?name=${encodeURIComponent(name)}&date=${encodeURIComponent(date)}`

  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(99,102,241,0.08) 0%, rgba(14,165,233,0.08) 50%, rgba(139,92,246,0.08) 100%)',
      border: '1px solid rgba(99,102,241,0.25)',
      borderRadius: 20, padding: 'clamp(24px,4vw,40px)',
      textAlign: 'center',
    }}>
      {/* Seal */}
      <div style={{
        width: 80, height: 80, margin: '0 auto 20px',
        borderRadius: '50%',
        background: 'linear-gradient(135deg, var(--app-violet), var(--app-accent))',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 0 0 8px rgba(99,102,241,0.12)',
      }}>
        <span style={{ fontSize: 36 }}>🎓</span>
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--app-violet)', marginBottom: 10 }}>
        Certificate of Completion
      </div>
      <h2 style={{
        fontSize: 'clamp(20px,3vw,28px)', fontWeight: 800, letterSpacing: '-0.03em',
        color: 'var(--text, #f0f0f5)', margin: '0 0 8px',
        fontFamily: 'var(--font-display)',
      }}>
        Wyber Certified
      </h2>
      <div style={{ fontSize: 14, color: 'var(--text2, var(--app-text-3))', marginBottom: 4 }}>Web Apps and Mobile Apps</div>
      <div style={{ fontSize: 13, color: 'var(--text3, var(--app-text-3))', marginBottom: 6 }}>Build · Iterate · Connect a database · Deploy · Export</div>

      <div style={{ margin: '20px auto', padding: '12px 24px', background: 'color-mix(in srgb, var(--app-text) 3%, transparent)', borderRadius: 10, border: '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', display: 'inline-block' }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text, #f0f0f5)' }}>{name}</div>
        <div style={{ fontSize: 12, color: 'var(--text3, var(--app-text-3))', marginTop: 2 }}>{date}</div>
      </div>

      {/* Stars */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginBottom: 24, color: 'var(--app-warn)' }}>
        {[0,1,2,3,4].map(i => <IconStar key={i} />)}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        <a href={ogUrl} download="wyber-certificate.png" target="_blank" rel="noreferrer"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 7,
            padding: '10px 18px', borderRadius: 9, fontSize: 13, fontWeight: 600,
            background: 'linear-gradient(135deg, var(--app-violet), var(--app-accent))',
            color: 'var(--app-on-solid)', textDecoration: 'none', border: 'none', cursor: 'pointer',
            transition: 'opacity 0.15s',
          }}>
          <IconDownload /> Download Certificate
        </a>
        <a href={linkedinUrl} target="_blank" rel="noreferrer"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 7,
            padding: '10px 18px', borderRadius: 9, fontSize: 13, fontWeight: 600,
            background: 'rgba(10,102,194,0.12)', border: '1px solid rgba(10,102,194,0.3)',
            color: '#0a66c2', textDecoration: 'none', transition: 'all 0.15s',
          }}>
          Share on LinkedIn
        </a>
        <a href={twitterUrl} target="_blank" rel="noreferrer"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 7,
            padding: '10px 18px', borderRadius: 9, fontSize: 13, fontWeight: 600,
            background: 'rgba(29,161,242,0.08)', border: '1px solid rgba(29,161,242,0.2)',
            color: '#1da1f2', textDecoration: 'none', transition: 'all 0.15s',
          }}>
          Share on X
        </a>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function LearnPage() {
  const [activeTrack, setActiveTrack] = useState<string>('web')
  const [progress, setProgress] = useState<Progress>({ completedSteps: [], completedTracks: [], certificateAt: null, userName: null })
  const [synced, setSynced] = useState(false)
  const supabase = createClient()

  // Load progress: DB first, fall back to localStorage
  useEffect(() => {
    const local = loadLocal()
    setProgress(local)

    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { setSynced(true); return }
      const res = await fetch('/api/learn/progress')
      if (res.ok) {
        const data = await res.json()
        if (data.progress) {
          setProgress(data.progress)
          saveLocal(data.progress)
        }
      }
      setSynced(true)
    })
  }, [])

  const syncProgress = useCallback(async (next: Progress) => {
    saveLocal(next)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    await fetch('/api/learn/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progress: next }),
    })
  }, [])

  const toggleStep = useCallback(async (stepId: string) => {
    const track = TRACKS.find(t => t.steps.some(s => s.id === stepId))
    if (!track) return

    setProgress(prev => {
      const already = prev.completedSteps.includes(stepId)
      const completedSteps = already
        ? prev.completedSteps.filter(s => s !== stepId)
        : [...prev.completedSteps, stepId]

      // Check if track is now complete
      const trackDone = track.steps.every(s => completedSteps.includes(s.id))
      const completedTracks = trackDone
        ? [...new Set([...prev.completedTracks, track.id])]
        : prev.completedTracks.filter(t => t !== track.id || !already)

      // Check if ALL six tracks are complete
      const allDone = TRACKS.every(t => completedTracks.includes(t.id))
      const certificateAt = allDone && !prev.certificateAt
        ? new Date().toISOString()
        : (allDone ? prev.certificateAt : null)

      const next = { ...prev, completedSteps, completedTracks, certificateAt }
      syncProgress(next)
      return next
    })
  }, [syncProgress])

  const track = TRACKS.find(t => t.id === activeTrack)!
  const allComplete = TRACKS.every(t => progress.completedTracks.includes(t.id))
  const totalSteps = TRACKS.reduce((s, t) => s + t.steps.length, 0)
  const completedCount = progress.completedSteps.length

  return (
    <>
      <Navbar />
      <style>{`
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
        .learn-track-btn:focus-visible { outline: 2px solid var(--focus, var(--app-violet)); outline-offset: 2px; }
        .learn-step-check:focus-visible { outline: 2px solid var(--focus, var(--app-violet)); outline-offset: 2px; }
        .learn-step-check { cursor: pointer; }
        @media (max-width: 767px) { .learn-layout { flex-direction: column !important; } .learn-sidebar { width: 100% !important; border-right: none !important; border-bottom: 1px solid var(--border, color-mix(in srgb, var(--app-text) 6%, transparent)) !important; flex-direction: row !important; gap: 4px !important; padding: 12px !important; overflow-x: auto !important; } .learn-sidebar-inner { flex-direction: row !important; gap: 4px !important; } .learn-track-btn { flex-direction: column !important; align-items: center !important; min-width: 80px !important; padding: 10px 8px !important; font-size: 11px !important; gap: 4px !important; } }
      `}</style>

      <main style={{ minHeight: '100vh', background: 'var(--bg, var(--app-surface))', color: 'var(--text, #f0f0f5)', fontFamily: 'var(--font-sans)' }}>

        {/* Hero */}
        <section style={{ textAlign: 'center', padding: 'clamp(48px,8vw,80px) clamp(20px,5vw,40px) clamp(32px,5vw,56px)', borderBottom: '1px solid var(--border, color-mix(in srgb, var(--app-text) 6%, transparent))' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--app-violet)', marginBottom: 14 }}>
            Interactive Learning
          </div>
          <h1 style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(28px,5vw,52px)', fontWeight: 800, letterSpacing: '-0.04em',
            color: 'var(--text, #f0f0f5)', margin: '0 0 16px', lineHeight: 1.1,
          }}>
            Learn to build with Wyber
          </h1>
          <p style={{ fontSize: 'clamp(14px,2vw,18px)', color: 'var(--text2, var(--app-text-3))', maxWidth: 520, margin: '0 auto 28px', lineHeight: 1.65 }}>
            Two tracks. Copy a prompt, open the builder, mark it done. Finish both and earn your Wyber Certified certificate.
          </p>

          {/* Overall progress bar */}
          <div style={{ maxWidth: 320, margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text3, var(--app-text-3))', fontWeight: 600 }}>Overall progress</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: completedCount === totalSteps ? '#10b981' : 'var(--text2, var(--app-text-3))' }}>
                {completedCount}/{totalSteps} steps
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 9999, background: 'color-mix(in srgb, var(--app-text) 6%, transparent)' }}>
              <div style={{
                height: '100%', borderRadius: 9999,
                background: 'linear-gradient(90deg, var(--app-violet), var(--app-accent))',
                width: `${(completedCount / totalSteps) * 100}%`,
                transition: 'width 0.4s ease',
              }} />
            </div>
          </div>
        </section>

        {/* Content */}
        <div className="learn-layout" style={{ display: 'flex', maxWidth: 1200, margin: '0 auto', minHeight: '70vh' }}>

          {/* Track sidebar */}
          <aside className="learn-sidebar" style={{
            width: 240, flexShrink: 0,
            borderRight: '1px solid var(--border, color-mix(in srgb, var(--app-text) 6%, transparent))',
            padding: '24px 12px',
            position: 'sticky', top: 0, alignSelf: 'flex-start', maxHeight: '100vh', overflowY: 'auto',
          }}>
            <div className="learn-sidebar-inner" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {TRACKS.map(t => {
                const trackComplete = progress.completedTracks.includes(t.id)
                const trackStepsDone = t.steps.filter(s => progress.completedSteps.includes(s.id)).length
                const isActive = t.id === activeTrack
                return (
                  <button
                    key={t.id}
                    className="learn-track-btn"
                    onClick={() => setActiveTrack(t.id)}
                    aria-pressed={isActive}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
                      background: isActive ? t.accent : 'transparent',
                      border: `1px solid ${isActive ? t.color + '40' : 'transparent'}`,
                      color: isActive ? t.color : 'var(--text2, var(--app-text-3))',
                      fontWeight: isActive ? 600 : 400,
                      fontSize: 13, transition: 'all 0.15s', textAlign: 'left', fontFamily: 'inherit',
                      width: '100%',
                    }}
                  >
                    <span style={{ flexShrink: 0, opacity: isActive ? 1 : 0.6 }}>{t.icon}</span>
                    <span style={{ flex: 1 }}>{t.title}</span>
                    {trackComplete
                      ? <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--app-text)' }}><IconCheck /></span>
                      : trackStepsDone > 0
                        ? <span style={{ fontSize: 11, fontWeight: 700, color: t.color, flexShrink: 0 }}>{trackStepsDone}/{t.steps.length}</span>
                        : null
                    }
                  </button>
                )
              })}
            </div>
          </aside>

          {/* Steps */}
          <section style={{ flex: 1, padding: 'clamp(20px,4vw,40px)', minWidth: 0 }}>

            {/* Track header */}
            <div style={{ marginBottom: 32 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <span style={{ color: track.color }}>{track.icon}</span>
                <h2 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(18px,3vw,26px)', fontWeight: 800, letterSpacing: '-0.03em',
                  color: 'var(--text, #f0f0f5)', margin: 0,
                }}>
                  {track.title}
                </h2>
                {progress.completedTracks.includes(track.id) && (
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 20, background: 'rgba(16,185,129,0.12)', color: 'var(--app-ok)', border: '1px solid rgba(16,185,129,0.25)' }}>
                    Complete ✓
                  </span>
                )}
              </div>
              <p style={{ fontSize: 14, color: 'var(--text2, var(--app-text-3))', margin: 0, lineHeight: 1.65 }}>{track.tagline}</p>
            </div>

            {/* Steps list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {track.steps.map((step, idx) => {
                const done = progress.completedSteps.includes(step.id)
                return (
                  <article
                    key={step.id}
                    style={{
                      background: done ? `color-mix(in srgb, ${track.color} 3%, transparent)` : 'color-mix(in srgb, var(--app-text) 2%, transparent)',
                      border: `1px solid ${done ? track.color + '30' : 'color-mix(in srgb, var(--app-text) 6%, transparent)'}`,
                      borderRadius: 14, padding: 'clamp(16px,3vw,24px)',
                      transition: 'all 0.2s',
                    }}
                  >
                    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                      {/* Checkbox */}
                      <button
                        className="learn-step-check"
                        onClick={() => toggleStep(step.id)}
                        aria-label={done ? `Mark step ${idx + 1} incomplete` : `Mark step ${idx + 1} complete`}
                        aria-checked={done}
                        role="checkbox"
                        style={{
                          width: 24, height: 24, borderRadius: 7, flexShrink: 0, marginTop: 2,
                          border: `2px solid ${done ? track.color: 'var(--app-text-3)'}`,
                          background: done ? track.color : 'transparent',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: 'var(--app-text)', transition: 'all 0.15s', fontFamily: 'inherit',
                        }}
                      >
                        {done && <IconCheck />}
                      </button>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: track.color, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                            Step {idx + 1}
                          </span>
                          <h3 style={{
                            fontSize: 'clamp(14px,2vw,16px)', fontWeight: 700, letterSpacing: '-0.01em',
                            color: done ? 'var(--text2, var(--app-text-3))' : 'var(--text, #f0f0f5)', margin: 0,
                            textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'color-mix(in srgb, var(--app-text) 20%, transparent)',
                          }}>
                            {step.title}
                          </h3>
                        </div>

                        <p style={{ fontSize: 13, color: 'var(--text2, var(--app-text-3))', lineHeight: 1.65, margin: '0 0 16px' }}>
                          {step.description}
                        </p>

                        {step.prompt && (
                          <div style={{
                            background: 'color-mix(in srgb, var(--app-bg) 25%, transparent)', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)',
                            borderRadius: 10, padding: '12px 14px', marginBottom: 14,
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text3, var(--app-text-3))' }}>
                                Try this prompt
                              </span>
                              <CopyButton text={step.prompt} />
                            </div>
                            <p style={{ fontSize: 13, color: 'var(--text2, var(--app-text-3))', lineHeight: 1.6, margin: 0, fontStyle: 'italic' }}>
                              &ldquo;{step.prompt}&rdquo;
                            </p>
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <Link
                            href={step.builderLink}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 6,
                              padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                              background: track.accent, border: `1px solid color-mix(in srgb, ${track.color} 21%, transparent)`,
                              color: track.color, textDecoration: 'none', transition: 'all 0.15s',
                            }}
                          >
                            {step.builderLabel} <IconArrow />
                          </Link>
                          {!done && (
                            <button
                              onClick={() => toggleStep(step.id)}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 5,
                                padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                                background: 'transparent', border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)',
                                color: 'var(--text3, var(--app-text-3))', cursor: 'pointer', transition: 'all 0.15s', fontFamily: 'inherit',
                              }}
                            >
                              Mark complete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>

            {/* Track done nudge */}
            {progress.completedTracks.includes(track.id) && (
              <div style={{ marginTop: 24, padding: '16px 20px', borderRadius: 12, background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 20 }}>🎉</span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--app-ok)', marginBottom: 2 }}>{track.title} complete!</div>
                  <div style={{ fontSize: 13, color: 'var(--text2, var(--app-text-3))' }}>
                    {progress.completedTracks.length < 5
                      ? `${5 - progress.completedTracks.length} track${5 - progress.completedTracks.length !== 1 ? 's' : ''} to go for your certificate.`
                      : 'All six tracks done — you earned the certificate!'}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Certificate section */}
        {allComplete && progress.certificateAt && (
          <section style={{
            maxWidth: 700, margin: '0 auto',
            padding: 'clamp(32px,5vw,60px) clamp(20px,5vw,40px)',
            borderTop: '1px solid var(--border, color-mix(in srgb, var(--app-text) 6%, transparent))',
          }}>
            <CertificateCard
              name={progress.userName || 'Wyber Builder'}
              date={new Date(progress.certificateAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
            />
          </section>
        )}

        {/* All-done teaser (not yet complete) */}
        {!allComplete && (
          <section style={{
            textAlign: 'center',
            padding: 'clamp(32px,5vw,60px) clamp(20px,5vw,40px)',
            borderTop: '1px solid var(--border, color-mix(in srgb, var(--app-text) 6%, transparent))',
          }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>🎓</div>
            <h3 style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(16px,2.5vw,22px)', fontWeight: 800, letterSpacing: '-0.02em',
              color: 'var(--text, #f0f0f5)', margin: '0 0 8px',
            }}>
              Complete all six tracks to earn your certificate
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text2, var(--app-text-3))', margin: 0 }}>
              {TRACKS.filter(t => !progress.completedTracks.includes(t.id)).map(t => t.title).join(', ')} remaining
            </p>
          </section>
        )}
      </main>
      <Footer />
    </>
  )
}
