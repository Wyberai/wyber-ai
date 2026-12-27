'use client'
import { useCallback, useEffect, useState } from 'react'
import { LANGS, TOUR, UI, isLang, type Lang } from '@/lib/welcome/copy'
import { meaningFor } from '@/lib/welcome/meanings'
import { LANG_KEY, WHO_KEY, tourOrder } from '@/lib/welcome/plan'

type Spot = { x: number; y: number; w: number; h: number; label: string; hint: string }

const read = (key: string) => { try { return localStorage.getItem(key) ?? '' } catch { return '' } }
const CLICKABLE = 'button, a[href], [role="button"], [role="tab"], [role="switch"], select, input[type="checkbox"], textarea'

function spots(): Spot[] {
  return [...document.querySelectorAll<HTMLElement>(CLICKABLE)].flatMap(el => {
    if (el.closest('[data-help-layer]')) return []
    const r = el.getBoundingClientRect()
    if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return []
    // Only what a tap would really reach.
    const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)))
    if (top && !el.contains(top) && !top.contains(el) && !top.closest('[data-help-layer]')) return []
    const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.getAttribute('placeholder') || '').split('\n')[0].trim()
    return label ? [{ x: r.left, y: r.top, w: r.width, h: r.height, label: label.slice(0, 60), hint: el.getAttribute('title') ?? '' }] : []
  })
}

const box = { position: 'fixed', zIndex: 100002, background: 'var(--app-raised, #15151f)', color: 'var(--app-text, #fff)', border: '1px solid var(--ide-border, #333)', borderRadius: 12, padding: 14, fontSize: 13, lineHeight: 1.55, boxShadow: '0 12px 40px rgba(0,0,0,.45)' } as const
const btn = { background: 'none', border: '1px solid currentColor', borderRadius: 8, color: 'inherit', padding: '6px 12px', cursor: 'pointer', fontSize: 12 } as const

/** A "?" that explains every button on the screen, and the tour. Opens from Settings with ?tour=1 or ?help=1. */
export function HelpLayer() {
  const [mode, setMode] = useState<'off' | 'help' | 'tour'>('off')
  const [found, setFound] = useState<Spot[]>([])
  const [picked, setPicked] = useState<Spot | null>(null)
  const [step, setStep] = useState(0)
  const [lang, setLang] = useState<Lang>('en')
  const [who, setWho] = useState('')

  const open = useCallback((next: 'help' | 'tour') => {
    const saved = read(LANG_KEY)
    if (isLang(saved)) setLang(saved)
    setWho(read(WHO_KEY))
    setStep(0); setPicked(null); setMode(next)
    if (next === 'help') setFound(spots())
  }, [])

  useEffect(() => {
    const asked = new URLSearchParams(location.search)
    // After the page has drawn, so there is something to point at.
    const timer = setTimeout(() => { if (asked.get('tour') === '1') open('tour'); else if (asked.get('help') === '1') open('help') }, 900)
    return () => clearTimeout(timer)
  }, [open])

  useEffect(() => {
    const asked = () => open('help')
    addEventListener('wyber-help', asked)
    return () => removeEventListener('wyber-help', asked)
  }, [open])

  useEffect(() => {
    if (mode === 'off') return
    const redraw = () => { if (mode === 'help') { setFound(spots()); setPicked(null) } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMode('off') }
    addEventListener('resize', redraw); addEventListener('scroll', redraw, true); addEventListener('keydown', key)
    return () => { removeEventListener('resize', redraw); removeEventListener('scroll', redraw, true); removeEventListener('keydown', key) }
  }, [mode])

  const rtl = LANGS.find(l => l.id === lang)?.rtl
  const order = tourOrder(who)
  const card = TOUR[order[Math.min(step, order.length - 1)]]

  return (
    <div data-help-layer>
      {mode === 'off' && (
        <button type="button" aria-label="What's this? Explain the buttons" onClick={() => open('help')}
          style={{ ...box, left: 10, bottom: 10, width: 30, height: 30, padding: 0, borderRadius: '50%', cursor: 'pointer', fontWeight: 700 }}>?</button>
      )}
      {mode === 'help' && (
        <>
          <div onClick={() => setPicked(null)} style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,.35)' }} />
          {found.map((s, i) => (
            <button key={i} type="button" aria-label={`Explain: ${s.label}`} onClick={() => setPicked(s)}
              style={{ position: 'fixed', zIndex: 100001, left: s.x, top: s.y, width: s.w, height: s.h, background: picked === s ? 'rgba(91,183,240,.35)' : 'transparent', border: '2px solid var(--app-accent, #5bb7f0)', borderRadius: 6, padding: 0, cursor: 'help' }} />
          ))}
          <div role="dialog" aria-label="What this does" style={{ ...box, left: 12, right: 12, maxWidth: 420, margin: '0 auto', ...(picked && picked.y > innerHeight / 2 ? { top: 12 } : { bottom: 12 }) }}>
            {picked
              ? <><b>{picked.label}</b><div>{meaningFor(picked.label, lang) || (picked.hint && picked.hint !== picked.label ? picked.hint : 'We have not written an explanation for this one yet.')}</div></>
              : <div>Tap any outlined button to see what it does. Nothing is pressed while this is on.</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <button type="button" style={btn} onClick={() => setMode('off')}>Close</button>
              <button type="button" style={btn} onClick={() => open('tour')}>Take the tour</button>
            </div>
          </div>
        </>
      )}
      {mode === 'tour' && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,.55)' }} />
          <div role="dialog" aria-modal="true" aria-label={card.title[lang]} dir={rtl ? 'rtl' : 'ltr'} lang={lang} style={{ ...box, left: 12, right: 12, maxWidth: 440, margin: '0 auto', top: '18%' }}>
            <div style={{ fontSize: 11, opacity: 0.7 }}>{step + 1} / {order.length}</div>
            <h3 style={{ margin: '4px 0 8px', fontSize: 17 }}>{card.title[lang]}</h3>
            <p style={{ margin: 0 }}>{card.text[lang]}</p>
            {order[step] === 'preview' && (
              <div aria-hidden="true" dir="ltr" style={{ display: 'flex', gap: 8, marginTop: 12, height: 120 }}>
                <div style={{ flex: 1, border: '1px solid var(--ide-border, #444)', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'flex-end' }}>
                  {[70, 90, 55].map((w, i) => <i key={i} style={{ width: `${w}%`, height: 10, borderRadius: 5, background: 'currentColor', opacity: 0.25 }} />)}
                </div>
                <div style={{ flex: 1.6, border: '2px solid var(--app-accent, #5bb7f0)', borderRadius: 8, padding: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {[0, 1, 2, 3].map(i => <i key={i} style={{ borderRadius: 6, background: 'currentColor', opacity: 0.18 }} />)}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'space-between' }}>
              <button type="button" style={btn} onClick={() => setMode('off')}>{UI.skip[lang]}</button>
              <span style={{ display: 'flex', gap: 8 }}>
                {step > 0 && <button type="button" style={btn} onClick={() => setStep(step - 1)}>{UI.back[lang]}</button>}
                <button type="button" style={{ ...btn, background: 'var(--app-accent, #5bb7f0)', borderColor: 'transparent', color: '#000' }} onClick={() => (step === order.length - 1 ? setMode('off') : setStep(step + 1))}>{step === order.length - 1 ? UI.done[lang] : UI.next[lang]}</button>
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
