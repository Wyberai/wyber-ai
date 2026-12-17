'use client'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { NOTES, SENTENCE } from './story-notes'

const StoryScene = dynamic(() => import('./StoryScene'), { ssr: false })

/**
 * One idea, shown not told: a messy week becomes a working site because of one sentence.
 *
 * How it is built, and why:
 *  - The page motion (copy, typing, chips, progress bar) is CSS scroll-driven animation (`animation-timeline`), declared in
 *    home-next.css. It runs on the compositor, needs no scroll handler, and cannot go stale when fonts or images load.
 *    The sentence is real text that is always in the DOM; each word just fades in on its own slice of the scroll.
 *  - The 3D transformation is a react-three-fiber scene (StoryScene). It needs scroll progress in JS, so this component
 *    reads it fresh from the element on every scroll. It mounts only if the browser supports scroll timelines, the
 *    visitor has not asked for reduced motion, and WebGL works. Otherwise the DOM version below is all there is.
 *  - Without scroll timelines or with reduced motion the CSS lays the three scenes out as a plain stacked section.
 */

const WORDS = SENTENCE.split(' ')
const CHIPS = ['Cost shown first', 'Errors repaired as it builds', 'Security checked on publish', 'Code is yours']

let capable: boolean | null = null
/** Scroll-driven CSS, no reduced-motion preference, and a working WebGL context. Decided once, in the browser only. */
function detect() {
  if (capable !== null) return capable
  let ok = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()') && matchMedia('(prefers-reduced-motion: no-preference)').matches
  if (ok) {
    try { const c = document.createElement('canvas'); ok = !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { ok = false }
  }
  capable = ok
  return ok
}
const noop = () => () => {}

export function ScrollStory() {
  const ref = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const enhanced = useSyncExternalStore(noop, detect, () => false)
  const [gl, setGl] = useState(false)
  const ready = useCallback(() => setGl(true), [])

  useEffect(() => {
    if (!enhanced) return
    let raf = 0
    const read = () => {
      raf = 0
      const el = ref.current; if (!el) return
      const r = el.getBoundingClientRect()
      const span = r.height - window.innerHeight
      progress.current = span > 0 ? Math.max(0, Math.min(1, -r.top / span)) : 0
    }
    const queue = () => { if (!raf) raf = requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', queue, { passive: true }); window.addEventListener('resize', queue)
    return () => { window.removeEventListener('scroll', queue); window.removeEventListener('resize', queue); if (raf) cancelAnimationFrame(raf) }
  }, [enhanced])

  return (
    <section className="hn-story" ref={ref} aria-labelledby="hn-story-h">
      <div className="hn-stick">
        <div className="hn-wrap hn-story-grid">
          <div className="hn-story-copy">
            <h2 id="hn-story-h" className="sg-sr">From a messy order book to a working website</h2>
            <div className="hn-steps" aria-hidden="true"><i className="hn-a hn-a-bar" /></div>
            <div className="hn-copyslot">
              <div className="hn-copy hn-a hn-a-c1"><span className="hn-step">01</span><h3>It starts as a mess.</h3><p>An order book in pencil, the same price questions on chat every day, and a price list nobody trusts. The work is real. The system is not.</p></div>
              <div className="hn-copy hn-a hn-a-c2"><span className="hn-step">02</span><h3>You say it in a sentence.</h3><p>No form, no spec. The cost is shown before anything is built, so there is no surprise at the end.</p></div>
              <div className="hn-copy hn-a hn-a-c3"><span className="hn-step">03</span><h3>It becomes the thing you use.</h3><p>A real site, live, with a working price estimator. This is an actual WyberAi build, not a mock-up.</p></div>
            </div>
          </div>

          <div className={`hn-stage${gl ? ' hn-gl' : ''}`} role="img" aria-label="A messy set of notes and messages becomes a furniture studio website after one sentence">
            {enhanced && <StoryScene progress={progress} onReady={ready} />}

            <div className="hn-mess hn-a hn-a-mess">
              {NOTES.map((n, i) => (
                <div key={n.id} className={`hn-note hn-m${i + 1}`}>
                  {n.title && <b>{n.title}</b>}
                  {n.lines.map(l => n.quote ? <em key={l}>{l}</em> : <span key={l}>{l}</span>)}
                </div>
              ))}
            </div>

            <div className="hn-promptcard hn-a hn-a-prompt">
              <span className="hn-ptag">Describe it</span>
              <p>{WORDS.map((w, i) => <span key={i} className="hn-w" style={{ ['--i' as string]: i }}>{w} </span>)}</p>
              <span className="hn-pcost">Estimated cost shown before the build</span>
            </div>

            <figure className="hn-appwrap hn-a hn-a-app">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/signal/builds/marrow-hero.png" alt="Marrow, a made-to-order furniture studio website built on WyberAi" width={1440} height={860} loading="lazy" />
              <div className="hn-chips">
                {CHIPS.map((c, i) => <span key={c} className={`hn-a hn-a-chip${i + 1}`}>{c}</span>)}
              </div>
            </figure>
          </div>
        </div>
      </div>
      <p className="hn-story-note hn-wrap">The notes are an illustration. The website is a real WyberAi build, live at wyberai.com/app/marrow-furniture-studio.</p>
    </section>
  )
}
