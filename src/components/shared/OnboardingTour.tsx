'use client'
import { useState, useEffect, useRef } from 'react'

const STEPS = [
  {
    title: 'Welcome to WyberAi 👋',
    desc: 'Build production-ready web and mobile apps with AI. Here’s the 30-second tour.',
    target: null,
  },
  {
    title: 'Build a web app',
    desc: 'Describe any web app in plain English. WyberAi writes fresh React code, wires up a database, and gives you a live URL — no templates, no boilerplate.',
    target: '[data-tour="build"]',
  },
  {
    title: 'Build a mobile app',
    desc: 'Same prompt box, real React Native apps. Preview on your phone via QR code, then export a ready-to-publish project for the App Store.',
    target: '[data-tour="build"]',
  },
  {
    title: "You're ready!",
    desc: 'Describe your first app in the box above and watch it build. It’ll be live in minutes.',
    target: null,
  },
]

export function OnboardingTour({ isNewUser }: { isNewUser: boolean }) {
  const [step, setStep] = useState(0)
  const [visible, setVisible] = useState(false)
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    // isNewUser is a per-account server signal (profiles.welcome_sent flips
    // exactly once, on the first post-signup dashboard load) — it's what stops
    // an existing account from seeing this tour again on a browser that never
    // set wyber_tour_done. The localStorage flag still guards against a reload
    // re-showing the tour mid-way through the SAME new-user session below.
    if (!isNewUser) return
    const done = localStorage.getItem('wyber_tour_done')
    if (!done) {
      // Set immediately (not only on finish/dismiss) so a reload partway
      // through doesn't re-trigger it — isNewUser itself won't be true again
      // on a later load anyway, but this also covers a same-request re-render.
      localStorage.setItem('wyber_tour_done', '1')
      setTimeout(() => setVisible(true), 1200)
    }
  }, [isNewUser])

  useEffect(() => {
    if (!visible) return
    const s = STEPS[step]
    if (s.target) {
      const el = document.querySelector(s.target)
      if (el) setRect(el.getBoundingClientRect())
      else setRect(null)
    } else setRect(null)
  }, [step, visible])

  const finish = () => { localStorage.setItem('wyber_tour_done', '1'); setVisible(false) }
  const next = () => step < STEPS.length - 1 ? setStep(s => s + 1) : finish()
  const prev = () => setStep(s => Math.max(0, s - 1))

  if (!visible) return null
  const s = STEPS[step]
  const isCenter = !s.target || !rect

  const cardStyle: React.CSSProperties = isCenter ? {
    position: 'fixed', top: '50%', left: '50%',
    transform: 'translate(-50%, -50%)',
  } : {
    position: 'fixed',
    top: rect ? rect.bottom + 12 : '50%',
    left: rect ? Math.max(16, Math.min(rect.left, window.innerWidth - 340)) : '50%',
  }

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'color-mix(in srgb, var(--app-bg) 65%, transparent)', zIndex: 10000, backdropFilter: 'blur(2px)' }} onClick={finish} />
      {rect && (
        <div style={{ position: 'fixed', top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12, borderRadius: 10, boxShadow: '0 0 0 9999px color-mix(in srgb, var(--app-bg) 65%, transparent)', border: '2px solid var(--app-accent)', zIndex: 10001, pointerEvents: 'none' }} />
      )}
      <div style={{ ...cardStyle, zIndex: 10002, width: 320, background: 'var(--app-surface)', border: '1px solid rgba(14,165,233,0.3)', borderRadius: 16, padding: 24, boxShadow: '0 24px 64px color-mix(in srgb, var(--app-bg) 60%, transparent)', fontFamily: 'var(--font-sans)' }}>
        <div style={{ display: 'flex', gap: 5, marginBottom: 16 }}>
          {STEPS.map((_, i) => (
            <div key={i} style={{ height: 4, flex: i === step ? 2 : 1, borderRadius: 2, background: i <= step ? 'var(--app-accent)' : 'color-mix(in srgb, var(--app-text) 10%, transparent)', transition: 'all 0.3s' }} />
          ))}
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--app-text)', marginBottom: 8 }}>{s.title}</div>
        <div style={{ fontSize: 13, color: 'var(--app-text-2)', lineHeight: 1.6, marginBottom: 20 }}>{s.desc}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {step > 0 && <button onClick={prev} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'transparent', color: 'var(--app-text-3)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>Back</button>}
          <button onClick={next} style={{ flex: 1, padding: '9px 16px', borderRadius: 8, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            {step === STEPS.length - 1 ? 'Start Building →' : 'Next →'}
          </button>
          <button onClick={finish} style={{ padding: '8px 10px', borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--app-text-3)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>Skip</button>
        </div>
      </div>
    </>
  )
}
