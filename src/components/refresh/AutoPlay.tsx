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
    let raf = 0, idle = 0, chain = 0
    let current: Element | null = null
    const played = new WeakSet<Element>()
    let lastY = scrollY - 1
    let startedAt = 0, holdUntil = 0
    // Their own input always wins. A scene interrupted this way is not marked as seen: it picks up again once they pause.
    const cancel = () => {
      clearTimeout(chain)
      if (!current || performance.now() - startedAt < 700) return // the tail of the wheel that brought them here
      cancelAnimationFrame(raf); played.delete(current); current = null
      holdUntil = performance.now() + 1200
    }
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown', 'pointerdown'] as const
    events.forEach(e => addEventListener(e, cancel, { passive: true }))

    const find = (sel: string) => document.querySelector<HTMLElement>(sel)
    const bounds = (el: HTMLElement) => { const top = el.getBoundingClientRect().top + scrollY; return { top, end: top + el.offsetHeight - innerHeight } }
    const run = (index: number) => {
      const el = find(SCENES[index].sel)
      if (!el) return
      const { top, end } = bounds(el)
      const from = scrollY, dist = end - from
      if (dist < 40) return
      current = el; startedAt = performance.now(); played.add(el)
      const t0 = performance.now(), ms = SCENES[index].ms * Math.max(0.3, Math.min(1.2, dist / (end - top)))
      const step = (now: number) => {
        if (current !== el) return
        const p = Math.min(1, (now - t0) / ms)
        scrollTo({ top: from + dist * ease(p), behavior: 'instant' }) // html has scroll-behavior:smooth, which would lag every frame
        if (p < 1) { raf = requestAnimationFrame(step); return }
        current = null; lastY = scrollY
        // The opening runs straight on into the six steps, so nobody has to scroll between them.
        if (index === 0) chain = window.setTimeout(() => run(1), 700)
      }
      raf = requestAnimationFrame(step)
    }

    const check = () => {
      if (current) return
      const wait = holdUntil - performance.now()
      if (wait > 0) { idle = window.setTimeout(check, wait + 20); return }
      const y = scrollY, down = y >= lastY; lastY = y
      for (let i = 0; i < SCENES.length; i++) {
        const el = find(SCENES[i].sel)
        if (!el) continue
        const { top, end } = bounds(el)
        // Start a little before a scene is pinned: stopping just short of it should still play it.
        const early = i === 0 ? -4 : innerHeight * 0.4
        if (y < top - innerHeight * 0.8 || y > end + innerHeight * 0.6) played.delete(el) // left the scene: may play again
        else if (down && !played.has(el) && y >= top - early && y < end - 40) { run(i); break }
      }
    }
    const onScroll = () => {
      if (current) return
      clearTimeout(idle)
      idle = window.setTimeout(check, 180) // start once their own scrolling has settled
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => { clearTimeout(idle); clearTimeout(chain); cancelAnimationFrame(raf); current = null; removeEventListener('scroll', onScroll); events.forEach(e => removeEventListener(e, cancel)) }
  }, [])
  return null
}
