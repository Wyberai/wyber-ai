'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BuildTheatre } from './BuildTheatre'
import { RfPrompt } from './RfPrompt'
import { HolidayOfferNote } from '@/components/HolidayOfferNote'
import { HERO } from '@/content/refresh/home'

/**
 * The homepage hero. The first screen is the logo (an app icon and the wordmark), the promise, and the prompt. Scrolling OPENS the
 * app: the icon grows from where it sits to the whole screen, and what it opens onto is a live build of whatever was typed in the
 * prompt (or one of three examples if nothing was typed). So the logo is the door, and the first thing behind it is the product.
 * Everything that moves is a scroll-driven animation on one named timeline (--o); the one script measures where the icon sits so the
 * animation starts exactly there, and carries the typed idea from the prompt to the build. Without scroll-driven animation, or with
 * reduced motion, the build is an ordinary section under the hero (the .op-fallback block).
 */
export type HeroAdapt = { line1?: string; line2?: string; lede?: string; placeholder?: string; seed?: string }

export function OpenHero({ adapt }: { adapt?: HeroAdapt } = {}) {
  const root = useRef<HTMLElement>(null)
  const slot = useRef<HTMLSpanElement>(null)
  const [idea, setIdea] = useState('')
  const [auto, setAuto] = useState(true)
  useEffect(() => { if (adapt?.seed) { setIdea(adapt.seed); setAuto(false) } }, [adapt?.seed])
  const onIdea = useCallback((v: string) => { setIdea(v); setAuto(false) }, [])

  useEffect(() => {
    const el = root.current, sl = slot.current; if (!el || !sl) return
    const measure = () => {
      const stick = el.querySelector('.op-stick') as HTMLElement
      // Layout offsets, not getBoundingClientRect: the row is still sliding into focus when this runs, and a measured
      // box would include that slide, leaving the animated icon below the printed one (two logos).
      let x = 0, y = 0
      for (let n: HTMLElement | null = sl; n && n !== stick; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop }
      const w = sl.offsetWidth
      el.style.setProperty('--ix', `${x}px`)
      el.style.setProperty('--iy', `${y}px`)
      el.style.setProperty('--ico', `${w}px`)
      el.style.setProperty('--s0', String(w / window.innerHeight))
    }
    measure(); el.classList.add('op-ready')
    const ro = new ResizeObserver(measure); ro.observe(sl)
    window.addEventListener('resize', measure)
    document.fonts?.ready.then(measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  const Mark = () => (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0EA5E9" /><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity=".4" /></svg>
  )
  return (
    <section className="op" ref={root} aria-labelledby="op-h1">
      <div className="op-stick">
        <div className="op-hero rf-wrap">
          <div className="op-row" aria-hidden="true"><span className="op-slot" ref={slot}><Mark /></span><b className="op-word">Wyber<i>Ai</i></b></div>
          <div className="op-grid">
            <h1 id="op-h1" className="op-h1"><span className="rf-sr">WyberAi. </span>{adapt?.line1 ? <><span>{adapt.line1}</span> <span><em>{adapt.line2}</em></span></> : <><span>Describe it.</span> <span>Watch it.</span> <span><em>Own it.</em></span></>}</h1>
            <div className="op-side">
              <p className="rf-lede">{adapt?.lede ?? HERO.lede}</p>
              <RfPrompt onIdea={onIdea} placeholder={adapt?.placeholder} />
              <p className="rf-fine">{HERO.fine}</p>
              <HolidayOfferNote />
            </div>
          </div>
        </div>
        <div className="op-shadow" aria-hidden="true" />
        <div className="op-clip" aria-hidden="true">
          <div className="op-scene"><div className="op-stage"><BuildTheatre idea={idea} auto={auto} /></div></div>
          <div className="op-face"><Mark /></div>
        </div>
      </div>
      <div className="op-fallback"><BuildTheatre idea={idea} auto={auto} /></div>
    </section>
  )
}
