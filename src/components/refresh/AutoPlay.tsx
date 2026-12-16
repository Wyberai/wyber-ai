'use client'
import { useEffect } from 'react'

/**
 * Plays the pinned scenes by themselves. When the visitor scrolls a pinned scene (the opening app, the six-step build, the row of
 * real apps) into place, the page scrolls through it at a steady pace, about 1.5 seconds for each of the six steps. The scene itself is
 * still driven by scroll position in CSS, so this only moves the scroll. Any wheel, touch, key or click hands control straight
 * back, and it never runs for people who ask for reduced motion.
 */
const SCENES: { sel: string; ms: number }[] = [
  { sel: '.rf .op', ms: 2600 },
  { sel: '.rf .rf-j', ms: 9000 },
  { sel: '.rf .rf-wall', ms: 7000 },
]
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

export function AutoPlay() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let busy = false
    const played = new WeakSet<Element>()
    let lastY = scrollY - 1
    let startedAt = 0
    const cancel = () => { if (busy && performance.now() - startedAt > 700) { cancelAnimationFrame(raf); busy = false } } // ignore the tail of the wheel that brought them here
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown', 'pointerdown'] as const
    events.forEach(e => addEventListener(e, cancel, { passive: true }))

    const run = (el: HTMLElement, ms: number) => {
      const top = el.offsetTop, end = top + el.offsetHeight - innerHeight
      const from = scrollY, dist = end - from
      if (dist < 40) return
      busy = true; startedAt = performance.now(); played.add(el)
      const t0 = performance.now()
      const step = (now: number) => {
        if (!busy) return
        const p = Math.min(1, (now - t0) / (ms * Math.min(1, dist / (end - top))))
        scrollTo({ top: from + dist * ease(p), behavior: 'instant' }) // html has scroll-behavior:smooth, which would lag every frame
        if (p < 1) raf = requestAnimationFrame(step); else busy = false
      }
      raf = requestAnimationFrame(step)
    }

    let idle = 0
    const onScroll = () => {
      if (busy) return
      clearTimeout(idle)
      idle = window.setTimeout(check, 180) // start once their own scrolling has settled
    }
    const check = () => {
      const y = scrollY, down = y > lastY; lastY = y
      if (busy) return
      for (const { sel, ms } of SCENES) {
        const el = document.querySelector<HTMLElement>(sel)
        if (!el) continue
        const top = el.getBoundingClientRect().top + y
        const end = top + el.offsetHeight - innerHeight
        if (y < top - innerHeight * 0.6 || y > end + innerHeight * 0.6) played.delete(el) // left the scene: may play again
        else if (down && !played.has(el) && y >= top + 4 && y < end - 40) { run(el, ms); break }
      }
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => { clearTimeout(idle); cancel(); removeEventListener('scroll', onScroll); events.forEach(e => removeEventListener(e, cancel)) }
  }, [])
  return null
}
