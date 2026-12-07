// WYBER IMMERSIVE — our own video, scroll and motion sections for generated websites, web apps and SaaS pages.
//
// Injected as `src/wyber-immersive.tsx` next to the UI kit (same rules: transient, user files win, tree-shaken when unused). Every composition
// here is our own; no third-party section, template or code is used (jiro.build's terms forbid that in a component library, see
// docs/design-reference/jiro-sections-used.md).
//
// RULES: the source lives in a String.raw template, so NO backticks and NO dollar-brace sequences inside it. Colours come from the semantic
// tokens, except white text and black scrims over a video or photograph. Everything honours reduced-motion. Every media slot works with
// nothing in it: a slow moving scene in the site's own colours is drawn instead of an empty box.

export const WYBER_IMMERSIVE_PATH = 'src/wyber-immersive.tsx'

export const WYBER_IMMERSIVE_SOURCE = String.raw`// Wyber Immersive — motion and video sections provided by the platform. Auto-injected.
import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform, useReducedMotion, useMotionValue, useSpring, useInView } from 'framer-motion'
import { Play, Pause, ArrowRight, ArrowUpRight, X, Check, Minus, ChevronLeft, ChevronRight, Star } from 'lucide-react'

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]
const WRAP = 'mx-auto w-full max-w-[1240px] px-5 sm:px-8'
const DISPLAY = 'font-display text-[clamp(2rem,4.6vw,3.9rem)] font-semibold leading-[1.05] tracking-[-0.025em]'
const HUGE = 'font-display text-[clamp(2.6rem,8vw,7rem)] font-semibold leading-[0.98] tracking-[-0.035em]'
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring'
const SOLID = 'inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition-transform duration-200 hover:-translate-y-0.5 ' + FOCUS
const GHOST = 'inline-flex items-center gap-2 rounded-md border border-white/40 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 ' + FOCUS

export type Action = { label: string; href?: string; onClick?: () => void }
export type Item = { title: string; text: string; image?: string; meta?: string }

const jump = (a: Action) => (e: React.MouseEvent) => {
  if (a.onClick) { e.preventDefault(); a.onClick(); return }
  if (a.href && a.href.startsWith('#') && !a.href.startsWith('#/')) { const el = document.querySelector(a.href); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth' }) } }
}
function Go({ action, ghost, className }: { action?: Action; ghost?: boolean; className?: string }) {
  if (!action) return null
  return <a href={action.href || '#'} onClick={jump(action)} className={(ghost ? GHOST : SOLID) + ' ' + (className || '')}>{action.label}<ArrowRight size={16} aria-hidden /></a>
}

/** Holds a value for a form piece, so it works the moment it is on the page. */
export function Live<T>({ initial, children }: { initial: T; children: (value: T, set: (next: T) => void) => React.ReactNode }) {
  const [value, set] = useState<T>(initial)
  return <>{children(value, set)}</>
}

/** A slow moving field of soft light in the site's own colours: what a media slot shows when it has no video or photo. */
export function AmbientScene({ className, seed = 1 }: { className?: string; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const calm = useReducedMotion()
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas && canvas.getContext('2d')
    if (!canvas || !ctx) return
    const css = getComputedStyle(document.documentElement)
    const token = (name: string, fallback: string) => (css.getPropertyValue(name).trim() || fallback).split(' ').join(', ')
    // A black-and-white theme would give grey smoke, so grey colours are swapped for warm and cool ones.
    const vivid = (value: string, instead: string) => (parseFloat(value.split(',')[1] || '0') < 18 ? instead : value)
    const colours = [vivid(token('--primary', '220 70% 50%'), '224, 76%, 52%'), vivid(token('--accent', '190 70% 45%'), '190, 80%, 44%'), vivid(token('--secondary', '260 40% 40%'), '22, 86%, 52%')]
    let frame = 0
    let raf = 0
    const draw = (time: number) => {
      const w = (canvas.width = Math.max(2, Math.floor(canvas.clientWidth / 4)))
      const h = (canvas.height = Math.max(2, Math.floor(canvas.clientHeight / 4)))
      ctx.fillStyle = '#0b0d12'
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 5; i++) {
        const t = time / 9000 + i * 1.7 + seed
        const x = w * (0.5 + 0.42 * Math.sin(t * (1 + i * 0.13)))
        const y = h * (0.5 + 0.38 * Math.cos(t * (0.8 + i * 0.11)))
        const r = Math.max(w, h) * (0.34 + 0.08 * Math.sin(t * 2))
        const g = ctx.createRadialGradient(x, y, 0, x, y, r)
        const c = colours[i % colours.length]
        g.addColorStop(0, 'hsla(' + c + ', 0.55)')
        g.addColorStop(1, 'hsla(' + c + ', 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    const loop = (time: number) => { if (frame++ % 3 === 0 && canvas.getBoundingClientRect().bottom > 0) draw(time); raf = requestAnimationFrame(loop) }
    draw(0)
    if (!calm) raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [calm, seed])
  return <canvas ref={ref} aria-hidden className={'h-full w-full ' + (className || '')} />
}

/** Video if there is one, else photo, else the moving scene. Videos play muted, loop, and stay still for people who ask for less motion. */
export function Media({ video, image, alt = '', className, seed }: { video?: string; image?: string; alt?: string; className?: string; seed?: number }) {
  const calm = useReducedMotion()
  const [broken, setBroken] = useState(false)
  const cls = 'h-full w-full object-cover ' + (className || '')
  if (video && !broken) return <video className={cls} src={video} poster={image} autoPlay={!calm} muted loop playsInline preload="metadata" onError={() => setBroken(true)} aria-label={alt || undefined} />
  if (image) return <img src={image} alt={alt} loading="lazy" decoding="async" className={cls} />
  return <AmbientScene className={className} seed={seed} />
}

function Rise({ children, delay = 0, className }: { children?: React.ReactNode; delay?: number; className?: string }) {
  const calm = useReducedMotion()
  if (calm) return <div className={className}>{children}</div>
  return <motion.div className={className} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.8, delay, ease: EASE }}>{children}</motion.div>
}
function Words({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const calm = useReducedMotion()
  return (
    <span className={className} aria-label={text}>
      {text.split(' ').map((word, i) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span className="inline-block" initial={calm ? false : { y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: delay + i * 0.07, ease: EASE }}>{word}&nbsp;</motion.span>
        </span>
      ))}
    </span>
  )
}
const Head = ({ title, text, light }: { title: string; text?: string; light?: boolean }) => (
  <Rise className="mb-10 max-w-2xl">
    <h2 className={DISPLAY + (light ? ' text-white' : ' text-foreground')}>{title}</h2>
    {text ? <p className={'mt-4 text-base leading-relaxed ' + (light ? 'text-white/75' : 'text-muted-foreground')}>{text}</p> : null}
  </Rise>
)

/* ------------------------------------------------------------------ heroes ------------------------------------------------------------------ */

type HeroBase = { headline: string; sub?: string; cta?: Action; secondary?: Action; video?: string; image?: string }

export function VideoHero({ headline, sub, cta, secondary, video, image }: HeroBase) {
  const [playing, setPlaying] = useState(true)
  const box = useRef<HTMLElement>(null)
  const toggle = () => { const v = box.current && box.current.querySelector('video'); if (!v) return; if (v.paused) { v.play(); setPlaying(true) } else { v.pause(); setPlaying(false) } }
  return (
    <section ref={box} className="relative flex min-h-[92vh] items-end overflow-hidden bg-black">
      <div className="absolute inset-0"><Media video={video} image={image} /></div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/30" aria-hidden />
      <div className={WRAP + ' relative pb-16 pt-32 md:pb-24'}>
        <h1 className={HUGE + ' max-w-5xl text-white'}><Words text={headline} /></h1>
        {sub ? <Rise delay={0.4}><p className="mt-6 max-w-xl text-lg leading-relaxed text-white/80">{sub}</p></Rise> : null}
        <Rise delay={0.55} className="mt-8 flex flex-wrap items-center gap-3"><Go action={cta} /><Go action={secondary} ghost /></Rise>
      </div>
      {video ? <button type="button" onClick={toggle} aria-label={playing ? 'Pause background video' : 'Play background video'} className={'absolute bottom-5 right-5 rounded-full border border-white/40 p-3 text-white ' + FOCUS}>{playing ? <Pause size={16} /> : <Play size={16} />}</button> : null}
    </section>
  )
}

export function CinematicHero({ headline, sub, cta, secondary, image }: HeroBase) {
  const ref = useRef<HTMLElement>(null)
  const calm = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '26%'])
  const fade = useTransform(scrollYProgress, [0, 0.75], [1, 0])
  return (
    <section ref={ref} className="relative flex min-h-screen items-center justify-center overflow-hidden bg-black text-center">
      <motion.div className="absolute inset-0" style={calm ? undefined : { y }}>
        <motion.div className="h-full w-full" initial={{ scale: 1 }} animate={calm ? undefined : { scale: 1.14 }} transition={{ duration: 22, repeat: Infinity, repeatType: 'reverse', ease: 'linear' }}>
          <Media image={image} seed={3} />
        </motion.div>
      </motion.div>
      <div className="absolute inset-0 bg-black/50" aria-hidden />
      <motion.div className={WRAP + ' relative flex flex-col items-center py-32'} style={calm ? undefined : { opacity: fade }}>
        <h1 className={HUGE + ' max-w-4xl text-white'}><Words text={headline} /></h1>
        {sub ? <p className="mt-6 max-w-xl text-lg text-white/80">{sub}</p> : null}
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Go action={cta} /><Go action={secondary} ghost /></div>
      </motion.div>
    </section>
  )
}

export function AmbientHero({ headline, sub, cta, secondary }: HeroBase) {
  return (
    <section className="relative flex min-h-[88vh] items-center overflow-hidden bg-black">
      <div className="absolute inset-0"><AmbientScene seed={7} /></div>
      <div className="absolute inset-0 bg-black/30" aria-hidden />
      <div className={WRAP + ' relative py-28'}>
        <h1 className={HUGE + ' max-w-5xl text-white'}><Words text={headline} /></h1>
        {sub ? <Rise delay={0.4}><p className="mt-6 max-w-lg text-lg text-white/80">{sub}</p></Rise> : null}
        <Rise delay={0.55} className="mt-9 flex flex-wrap gap-3"><Go action={cta} /><Go action={secondary} ghost /></Rise>
      </div>
    </section>
  )
}

export function ScrollExpandHero({ headline, sub, cta, video, image }: HeroBase) {
  const ref = useRef<HTMLElement>(null)
  const calm = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const width = useTransform(scrollYProgress, [0, 0.8], ['72%', '100%'])
  const height = useTransform(scrollYProgress, [0, 0.8], ['44vh', '100vh'])
  const radius = useTransform(scrollYProgress, [0, 0.8], [20, 0])
  return (
    <section ref={ref} className={calm ? 'bg-background py-20' : 'relative h-[220vh] bg-background'}>
      <div className={calm ? '' : 'sticky top-0 flex h-screen flex-col items-center justify-center overflow-hidden'}>
        <div className={WRAP + ' text-center'}>
          <h1 className={DISPLAY + ' text-foreground'}><Words text={headline} /></h1>
          {sub ? <p className="mx-auto mt-4 max-w-xl text-muted-foreground">{sub}</p> : null}
          <div className="mt-6 flex justify-center"><Go action={cta} /></div>
        </div>
        <motion.div className="mx-auto mt-10 overflow-hidden bg-muted" style={calm ? { width: '90%', height: '60vh', borderRadius: 20 } : { width, height, borderRadius: radius }}>
          <Media video={video} image={image} seed={4} />
        </motion.div>
      </div>
    </section>
  )
}

export function SlideshowHero({ slides, cta, seconds = 6 }: { slides: { headline: string; sub?: string; image?: string }[]; cta?: Action; seconds?: number }) {
  const [at, setAt] = useState(0)
  const calm = useReducedMotion()
  useEffect(() => { if (calm || slides.length < 2) return; const id = setTimeout(() => setAt(a => (a + 1) % slides.length), seconds * 1000); return () => clearTimeout(id) }, [at, calm, seconds, slides.length])
  const slide = slides[at] || slides[0]
  return (
    <section className="relative flex min-h-[90vh] items-end overflow-hidden bg-black" aria-roledescription="carousel">
      <AnimatePresence>
        <motion.div key={at} className="absolute inset-0" initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.4, ease: EASE }}>
          <Media image={slide.image} alt={slide.headline} seed={at + 2} />
        </motion.div>
      </AnimatePresence>
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-black/20" aria-hidden />
      <div className={WRAP + ' relative pb-14 pt-32'}>
        <h1 key={at} className={HUGE + ' max-w-4xl text-white'}><Words text={slide.headline} /></h1>
        {slide.sub ? <p className="mt-5 max-w-lg text-white/80">{slide.sub}</p> : null}
        <div className="mt-8"><Go action={cta} /></div>
        <div className="mt-10 flex gap-2">
          {slides.map((s, i) => (
            <button key={i} type="button" onClick={() => setAt(i)} aria-label={'Show ' + s.headline} aria-current={i === at} className={'h-1.5 flex-1 max-w-24 overflow-hidden rounded-sm bg-white/25 ' + FOCUS}>
              {i === at ? <motion.span key={at} className="block h-full bg-white" initial={{ width: calm ? '100%' : '0%' }} animate={{ width: '100%' }} transition={{ duration: calm ? 0 : seconds, ease: 'linear' }} /> : null}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

export function ProductStageHero({ headline, sub, cta, secondary, image, children }: HeroBase & { children?: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const calm = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'center start'] })
  const tilt = useTransform(scrollYProgress, [0, 1], [18, 0])
  const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1.02])
  return (
    <section ref={ref} className="overflow-hidden bg-background pb-16 pt-28 text-center">
      <div className={WRAP}>
        <h1 className={HUGE + ' mx-auto max-w-4xl text-foreground'}><Words text={headline} /></h1>
        {sub ? <Rise delay={0.35}><p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">{sub}</p></Rise> : null}
        <Rise delay={0.5} className="mt-8 flex flex-wrap justify-center gap-3"><Go action={cta} />{secondary ? <a href={secondary.href || '#'} onClick={jump(secondary)} className={'inline-flex items-center rounded-md border border-border px-6 py-3.5 text-sm font-semibold text-foreground hover:bg-muted ' + FOCUS}>{secondary.label}</a> : null}</Rise>
        <div className="mt-14 [perspective:1400px]">
          <motion.div className="mx-auto overflow-hidden rounded-xl border border-border bg-card shadow-2xl" style={calm ? undefined : { rotateX: tilt, scale }}>
            <div className="flex gap-1.5 border-b border-border p-3" aria-hidden><span className="h-2.5 w-2.5 rounded-full bg-muted" /><span className="h-2.5 w-2.5 rounded-full bg-muted" /><span className="h-2.5 w-2.5 rounded-full bg-muted" /></div>
            <div className="aspect-[16/9]">{children || <Media image={image} seed={5} />}</div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

export function SplitVideoHero({ headline, sub, cta, secondary, video, image }: HeroBase) {
  return (
    <section className="bg-background py-24">
      <div className={WRAP + ' grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]'}>
        <div>
          <h1 className={HUGE + ' text-foreground'}><Words text={headline} /></h1>
          {sub ? <Rise delay={0.35}><p className="mt-6 max-w-md text-lg text-muted-foreground">{sub}</p></Rise> : null}
          <Rise delay={0.5} className="mt-8 flex flex-wrap gap-3"><Go action={cta} />{secondary ? <a href={secondary.href || '#'} onClick={jump(secondary)} className={'inline-flex items-center rounded-md border border-border px-6 py-3.5 text-sm font-semibold text-foreground hover:bg-muted ' + FOCUS}>{secondary.label}</a> : null}</Rise>
        </div>
        <Rise delay={0.2} className="aspect-[4/5] overflow-hidden rounded-2xl bg-muted"><Media video={video} image={image} seed={8} /></Rise>
      </div>
    </section>
  )
}

export function TypeHero({ words, sub, cta }: { words: string[]; sub?: string; cta?: Action }) {
  const [at, setAt] = useState(0)
  const calm = useReducedMotion()
  useEffect(() => { if (calm) return; const id = setInterval(() => setAt(a => (a + 1) % words.length), 2200); return () => clearInterval(id) }, [calm, words.length])
  return (
    <section className="flex min-h-[86vh] items-center bg-background py-24">
      <div className={WRAP}>
        <h1 className="font-display text-[clamp(3rem,12vw,11rem)] font-semibold leading-[0.95] tracking-[-0.045em] text-foreground" aria-label={words.join(', ')}>
          <span className="block h-[1.05em] overflow-hidden" aria-hidden>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={at} className="block text-primary" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={{ duration: 0.6, ease: EASE }}>{words[at]}</motion.span>
            </AnimatePresence>
          </span>
        </h1>
        {sub ? <p className="mt-8 max-w-xl text-xl text-muted-foreground">{sub}</p> : null}
        <div className="mt-9"><Go action={cta} /></div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- scroll stories ------------------------------------------------------------- */

export function StackingCards({ title, items }: { title: string; items: Item[] }) {
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        {items.map((item, i) => (
          <article key={i} className="sticky mb-6 grid min-h-[340px] overflow-hidden rounded-2xl border border-border bg-card shadow-lg md:grid-cols-2" style={{ top: 88 + i * 18 }}>
            <div className="flex flex-col justify-between gap-8 p-8 md:p-12">
              <span className="font-display text-5xl text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
              <div><h3 className="font-display text-3xl font-semibold text-foreground">{item.title}</h3><p className="mt-3 max-w-md text-muted-foreground">{item.text}</p></div>
            </div>
            <div className="min-h-[220px] bg-muted"><Media image={item.image} alt={item.title} seed={i + 1} /></div>
          </article>
        ))}
      </div>
    </section>
  )
}

export function HorizontalReel({ title, items }: { title: string; items: Item[] }) {
  const ref = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const calm = useReducedMotion()
  const [travel, setTravel] = useState(0)
  useEffect(() => {
    const measure = () => { if (track.current) setTravel(Math.max(0, track.current.scrollWidth - window.innerWidth)) }
    measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure)
  }, [items.length])
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const x = useTransform(scrollYProgress, [0, 1], [0, -travel])
  return (
    <section ref={ref} className="relative bg-background" style={calm ? undefined : { height: 'calc(100vh + ' + travel + 'px)' }}>
      <div className={calm ? 'py-20' : 'sticky top-0 flex h-screen flex-col justify-center overflow-hidden'}>
        <div className={WRAP}><h2 className={DISPLAY + ' mb-8 text-foreground'}>{title}</h2></div>
        <motion.div ref={track} className={'flex gap-5 px-5 sm:px-8 ' + (calm ? 'overflow-x-auto pb-4' : 'w-max')} style={calm ? undefined : { x }}>
          {items.map((item, i) => (
            <figure key={i} className="w-[78vw] max-w-[460px] shrink-0">
              <div className="aspect-[4/3] overflow-hidden rounded-xl bg-muted"><Media image={item.image} alt={item.title} seed={i + 11} /></div>
              <figcaption className="mt-4"><h3 className="text-lg font-semibold text-foreground">{item.title}</h3><p className="mt-1 text-sm text-muted-foreground">{item.text}</p></figcaption>
            </figure>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

export function PinnedSteps({ title, items }: { title: string; items: Item[] }) {
  const [at, setAt] = useState(0)
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            {items.map((item, i) => (
              <motion.div key={i} onViewportEnter={() => setAt(i)} viewport={{ margin: '-45% 0px -45% 0px' }} className={'border-l-2 py-12 pl-6 transition-colors lg:min-h-[60vh] ' + (i === at ? 'border-primary' : 'border-border')}>
                <h3 className="font-display text-2xl font-semibold text-foreground">{item.title}</h3>
                <p className="mt-3 max-w-md text-muted-foreground">{item.text}</p>
                <div className="mt-6 aspect-video overflow-hidden rounded-xl bg-muted lg:hidden"><Media image={item.image} alt={item.title} seed={i + 21} /></div>
              </motion.div>
            ))}
          </div>
          <div className="hidden lg:block">
            <div className="sticky top-24 aspect-square overflow-hidden rounded-2xl bg-muted">
              <AnimatePresence>
                <motion.div key={at} className="absolute inset-0" initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7, ease: EASE }}>
                  <Media image={items[at] && items[at].image} alt={items[at] && items[at].title} seed={at + 21} />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function ScrollWords({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const calm = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.4'] })
  const words = text.split(' ')
  return (
    <section className="bg-background py-32">
      <div className={WRAP}>
        <p ref={ref} className="max-w-4xl font-display text-[clamp(1.8rem,4vw,3.4rem)] font-medium leading-[1.2] text-foreground">
          {words.map((w, i) => <Lit key={i} word={w} at={i / words.length} next={(i + 1) / words.length} progress={scrollYProgress} calm={!!calm} />)}
        </p>
      </div>
    </section>
  )
}
function Lit({ word, at, next, progress, calm }: { word: string; at: number; next: number; progress: any; calm: boolean }) {
  const opacity = useTransform(progress, [at, next], [0.18, 1])
  return <motion.span style={calm ? undefined : { opacity }}>{word} </motion.span>
}

export function ParallaxQuote({ quote, name, role, image }: { quote: string; name: string; role?: string; image?: string }) {
  const ref = useRef<HTMLElement>(null)
  const calm = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const y = useTransform(scrollYProgress, [0, 1], ['-14%', '14%'])
  return (
    <section ref={ref} className="relative flex min-h-[76vh] items-center overflow-hidden bg-black">
      <motion.div className="absolute -inset-y-[15%] inset-x-0" style={calm ? undefined : { y }}><Media image={image} seed={9} /></motion.div>
      <div className="absolute inset-0 bg-black/60" aria-hidden />
      <figure className={WRAP + ' relative py-24'}>
        <blockquote className={DISPLAY + ' max-w-4xl text-white'}>“{quote}”</blockquote>
        <figcaption className="mt-8 text-white/75"><strong className="text-white">{name}</strong>{role ? ', ' + role : ''}</figcaption>
      </figure>
    </section>
  )
}

export function ZoomGallery({ title, images }: { title: string; images: { src?: string; alt: string }[] }) {
  const calm = useReducedMotion()
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {images.map((img, i) => (
            <motion.div key={i} className={'overflow-hidden rounded-xl bg-muted ' + (i % 3 === 0 ? 'col-span-2 aspect-[16/10]' : 'aspect-square md:aspect-auto')} initial={calm ? false : { opacity: 0, scale: 0.88 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.8, delay: (i % 4) * 0.08, ease: EASE }}>
              <Media image={img.src} alt={img.alt} seed={i + 31} />
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------- media ------------------------------------------------------------------- */

export function VideoShowcase({ title, text, video, image }: { title: string; text?: string; video?: string; image?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const seen = useInView(box, { amount: 0.5 })
  const [playing, setPlaying] = useState(false)
  useEffect(() => { const v = ref.current; if (!v) return; if (!seen) { v.pause(); setPlaying(false) } }, [seen])
  const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) { v.play(); setPlaying(true) } else { v.pause(); setPlaying(false) } }
  return (
    <section className="bg-background py-24">
      <div className={WRAP + ' text-center'}>
        <div className="mx-auto"><Head title={title} text={text} /></div>
        <div ref={box} className="relative aspect-video overflow-hidden rounded-2xl bg-black">
          {video ? <video ref={ref} src={video} poster={image} playsInline loop preload="metadata" className="h-full w-full object-cover" /> : <Media image={image} seed={12} />}
          {video ? <button type="button" onClick={toggle} aria-label={playing ? 'Pause video' : 'Play video'} className={'absolute inset-0 flex items-center justify-center ' + FOCUS}>
            <span className={'flex h-20 w-20 items-center justify-center rounded-full bg-white text-black shadow-xl transition-opacity ' + (playing ? 'opacity-0' : 'opacity-100')}><Play size={28} /></span>
          </button> : null}
        </div>
      </div>
    </section>
  )
}

export function LightboxGallery({ title, images }: { title: string; images: { src?: string; alt: string }[] }) {
  const [open, setOpen] = useState<number | null>(null)
  const move = (by: number) => setOpen(o => (o === null ? o : (o + by + images.length) % images.length))
  useEffect(() => {
    if (open === null) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1) }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [open])
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {images.map((img, i) => (
            <button key={i} type="button" onClick={() => setOpen(i)} aria-label={'Open ' + img.alt} className={'group aspect-[4/3] overflow-hidden rounded-xl bg-muted ' + FOCUS}>
              <div className="h-full w-full transition-transform duration-700 group-hover:scale-110"><Media image={img.src} alt={img.alt} seed={i + 41} /></div>
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence>
        {open !== null ? (
          <motion.div role="dialog" aria-modal="true" aria-label={images[open].alt} className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="h-[70vh] w-full max-w-5xl overflow-hidden rounded-lg"><Media image={images[open].src} alt={images[open].alt} seed={open + 41} /></div>
            <button type="button" onClick={() => setOpen(null)} aria-label="Close" className={'absolute right-5 top-5 text-white ' + FOCUS}><X /></button>
            <button type="button" onClick={() => move(-1)} aria-label="Previous" className={'absolute left-3 text-white ' + FOCUS}><ChevronLeft size={34} /></button>
            <button type="button" onClick={() => move(1)} aria-label="Next" className={'absolute right-3 text-white ' + FOCUS}><ChevronRight size={34} /></button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  )
}

export function ExpandStrip({ title, items }: { title: string; items: Item[] }) {
  const [at, setAt] = useState(0)
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="flex flex-col gap-3 md:h-[460px] md:flex-row">
          {items.map((item, i) => (
            <button key={i} type="button" onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)} aria-expanded={i === at} className={'relative min-h-[180px] overflow-hidden rounded-xl bg-muted text-left transition-[flex-grow] duration-500 ' + (i === at ? 'md:grow-[4]' : 'md:grow') + ' md:basis-0 ' + FOCUS}>
              <div className="absolute inset-0"><Media image={item.image} alt="" seed={i + 51} /></div>
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" aria-hidden />
              <div className="absolute bottom-0 p-5">
                <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                <p className={'mt-1 max-w-xs text-sm text-white/80 transition-opacity ' + (i === at ? 'opacity-100' : 'md:opacity-0')}>{item.text}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function River({ children, reverse, seconds = 38 }: { children: React.ReactNode; reverse?: boolean; seconds?: number }) {
  return (
    <div className="wi-river flex overflow-hidden">
      {[0, 1].map(copy => <div key={copy} aria-hidden={copy === 1} className="flex shrink-0 gap-4 pr-4" style={{ animation: 'wi-slide ' + seconds + 's linear infinite', animationDirection: reverse ? 'reverse' : 'normal' }}>{children}</div>)}
      <style>{'@keyframes wi-slide{to{transform:translateX(-100%)}}.wi-river:hover>div{animation-play-state:paused}@media (prefers-reduced-motion:reduce){.wi-river>div{animation:none!important}}'}</style>
    </div>
  )
}

export function ImageWall({ title, images }: { title: string; images: { src?: string; alt: string }[] }) {
  const row = (list: typeof images, offset: number) => list.map((img, i) => <div key={i} className="h-48 w-72 overflow-hidden rounded-xl bg-muted md:h-60 md:w-96"><Media image={img.src} alt={img.alt} seed={i + offset} /></div>)
  return (
    <section className="space-y-4 overflow-hidden bg-background py-24">
      <div className={WRAP}><Head title={title} /></div>
      <River>{row(images, 61)}</River>
      <River reverse seconds={46}>{row([...images].reverse(), 71)}</River>
    </section>
  )
}

export function CursorList({ title, items }: { title: string; items: Item[] }) {
  const [at, setAt] = useState<number | null>(null)
  const x = useSpring(useMotionValue(0), { stiffness: 220, damping: 28 })
  const y = useSpring(useMotionValue(0), { stiffness: 220, damping: 28 })
  return (
    <section className="relative bg-background py-24" onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); x.set(e.clientX - r.left + 24); y.set(e.clientY - r.top - 100) }} onMouseLeave={() => setAt(null)}>
      <div className={WRAP}>
        <Head title={title} />
        <ul>
          {items.map((item, i) => (
            <li key={i} onMouseEnter={() => setAt(i)} className="group grid gap-2 border-t border-border py-7 last:border-b md:grid-cols-[1fr_1fr_auto] md:items-center">
              <h3 className="font-display text-3xl font-semibold text-foreground transition-transform duration-300 group-hover:translate-x-2">{item.title}</h3>
              <p className="text-muted-foreground">{item.text}</p>
              <span className="flex items-center gap-2 text-sm text-muted-foreground">{item.meta}<ArrowUpRight size={18} aria-hidden /></span>
            </li>
          ))}
        </ul>
      </div>
      {at !== null ? <motion.div aria-hidden className="pointer-events-none absolute left-0 top-0 hidden h-52 w-72 overflow-hidden rounded-xl shadow-2xl md:block" style={{ x, y }}><Media image={items[at].image} seed={at + 81} /></motion.div> : null}
    </section>
  )
}

/* ----------------------------------------------------------- proof and selling ----------------------------------------------------------- */

export function CaseTabs({ title, cases }: { title: string; cases: { tab: string; title: string; text: string; result?: string; image?: string }[] }) {
  const [at, setAt] = useState(0)
  const c = cases[at]
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div role="tablist" className="mb-8 flex flex-wrap gap-2">
          {cases.map((item, i) => <button key={i} role="tab" aria-selected={i === at} type="button" onClick={() => setAt(i)} className={'rounded-md border px-4 py-2 text-sm font-semibold ' + (i === at ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted') + ' ' + FOCUS}>{item.tab}</button>)}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={at} role="tabpanel" className="grid overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-2" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.35 }}>
            <div className="p-8 md:p-12">
              <h3 className="font-display text-3xl font-semibold text-foreground">{c.title}</h3>
              <p className="mt-4 text-muted-foreground">{c.text}</p>
              {c.result ? <p className="mt-8 font-display text-4xl font-semibold text-primary">{c.result}</p> : null}
            </div>
            <div className="min-h-[280px] bg-muted"><Media image={c.image} alt={c.title} seed={at + 91} /></div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  )
}

export function PricingSwitch({ title, plans, yearlyNote = '2 months free', onChoose }: { title: string; plans: { name: string; monthly: string; yearly: string; features: string[]; featured?: boolean }[]; yearlyNote?: string; onChoose?: (name: string, period: 'monthly' | 'yearly') => void }) {
  const [yearly, setYearly] = useState(false)
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="mb-10 inline-flex items-center gap-1 rounded-lg border border-border p-1">
          {[false, true].map(v => (
            <button key={String(v)} type="button" aria-pressed={yearly === v} onClick={() => setYearly(v)} className={'relative rounded-md px-4 py-2 text-sm font-semibold ' + (yearly === v ? 'text-primary-foreground' : 'text-foreground') + ' ' + FOCUS}>
              {yearly === v ? <motion.span layoutId="wi-period" className="absolute inset-0 rounded-md bg-primary" /> : null}
              <span className="relative">{v ? 'Yearly' : 'Monthly'}</span>
            </button>
          ))}
          <span className="px-3 text-xs text-muted-foreground">{yearlyNote}</span>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {plans.map((p, i) => (
            <Rise key={p.name} delay={i * 0.08} className={'flex flex-col rounded-2xl border p-8 ' + (p.featured ? 'border-primary bg-card shadow-xl' : 'border-border bg-card')}>
              <h3 className="text-lg font-semibold text-foreground">{p.name}</h3>
              <p className="mt-4 h-12 overflow-hidden font-display text-4xl font-semibold text-foreground">
                <AnimatePresence mode="popLayout" initial={false}><motion.span key={yearly ? 'y' : 'm'} className="block" initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: -40 }}>{yearly ? p.yearly : p.monthly}</motion.span></AnimatePresence>
              </p>
              <ul className="my-6 flex-1 space-y-3">{p.features.map(f => <li key={f} className="flex gap-2 text-sm text-muted-foreground"><Check size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden />{f}</li>)}</ul>
              <button type="button" onClick={() => onChoose && onChoose(p.name, yearly ? 'yearly' : 'monthly')} className={'rounded-md px-4 py-3 text-sm font-semibold ' + (p.featured ? 'bg-primary text-primary-foreground' : 'border border-border text-foreground hover:bg-muted') + ' ' + FOCUS}>Choose {p.name}</button>
            </Rise>
          ))}
        </div>
      </div>
    </section>
  )
}

type Review = { quote: string; name: string; role?: string }

export function ReviewRiver({ title, reviews }: { title: string; reviews: Review[] }) {
  const cards = (list: Review[]) => list.map((r, i) => (
    <figure key={i} className="w-80 rounded-xl border border-border bg-card p-6 md:w-96">
      <blockquote className="text-sm leading-relaxed text-foreground">{r.quote}</blockquote>
      <figcaption className="mt-4 text-xs text-muted-foreground"><strong className="text-foreground">{r.name}</strong>{r.role ? ' · ' + r.role : ''}</figcaption>
    </figure>
  ))
  return (
    <section className="space-y-4 overflow-hidden bg-background py-24">
      <div className={WRAP}><Head title={title} /></div>
      <River seconds={42}>{cards(reviews)}</River>
      <River reverse seconds={50}>{cards([...reviews].reverse())}</River>
    </section>
  )
}

export function FlipReviews({ title, reviews }: { title: string; reviews: Review[] }) {
  const [flipped, setFlipped] = useState<Record<number, boolean>>({})
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} text="Tap a card to read it." />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.map((r, i) => (
            <button key={i} type="button" aria-pressed={!!flipped[i]} onClick={() => setFlipped(f => ({ ...f, [i]: !f[i] }))} className={'h-64 text-left [perspective:1000px] ' + FOCUS}>
              <motion.span className="relative block h-full w-full [transform-style:preserve-3d]" animate={{ rotateY: flipped[i] ? 180 : 0 }} transition={{ duration: 0.7, ease: EASE }}>
                <span className="absolute inset-0 flex flex-col justify-between rounded-2xl bg-primary p-7 text-primary-foreground [backface-visibility:hidden]">
                  <span className="flex gap-1" aria-label="Review">{[0, 1, 2, 3, 4].map(s => <Star key={s} size={16} fill="currentColor" aria-hidden />)}</span>
                  <span className="font-display text-2xl font-semibold">{r.name}<span className="block text-sm font-normal opacity-80">{r.role}</span></span>
                </span>
                <span className="absolute inset-0 flex items-center rounded-2xl border border-border bg-card p-7 text-foreground [backface-visibility:hidden] [transform:rotateY(180deg)]">{r.quote}</span>
              </motion.span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function Count({ value, suffix = '' }: { value: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seen = useInView(ref, { once: true })
  const calm = useReducedMotion()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!seen) return
    if (calm) { setN(value); return }
    let raf = 0
    const start = performance.now()
    const step = (now: number) => { const p = Math.min(1, (now - start) / 1600); setN(Math.round(value * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [seen, value, calm])
  return <span ref={ref}>{n.toLocaleString()}{suffix}</span>
}
export function CountStats({ title, stats }: { title?: string; stats: { value: number; suffix?: string; label: string }[] }) {
  return (
    <section className="border-y border-border bg-card py-20">
      <div className={WRAP}>
        {title ? <Head title={title} /> : null}
        <dl className="grid grid-cols-2 gap-10 lg:grid-cols-4">
          {stats.map(s => <div key={s.label}><dd className="font-display text-5xl font-semibold text-foreground md:text-6xl"><Count value={s.value} suffix={s.suffix} /></dd><dt className="mt-2 text-sm text-muted-foreground">{s.label}</dt></div>)}
        </dl>
      </div>
    </section>
  )
}

export function VersusTable({ title, us, them, rows }: { title: string; us: string; them: string; rows: { feature: string; us: boolean | string; them: boolean | string }[] }) {
  const cell = (v: boolean | string) => typeof v === 'string' ? v : v ? <Check size={18} className="mx-auto text-primary" aria-label="Yes" /> : <Minus size={18} className="mx-auto text-muted-foreground" aria-label="No" />
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead><tr className="border-b border-border"><th className="p-4 font-semibold text-muted-foreground" scope="col">What you get</th><th className="bg-card p-4 text-center font-semibold text-foreground" scope="col">{us}</th><th className="p-4 text-center font-semibold text-muted-foreground" scope="col">{them}</th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.feature} className="border-b border-border last:border-0"><th scope="row" className="p-4 font-medium text-foreground">{r.feature}</th><td className="bg-card p-4 text-center text-foreground">{cell(r.us)}</td><td className="p-4 text-center text-muted-foreground">{cell(r.them)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

export function SavingsCalculator({ title, label, unit = '', min, max, start, rate, resultLabel, prefix = '', cta }: { title: string; label: string; unit?: string; min: number; max: number; start: number; rate: number; resultLabel: string; prefix?: string; cta?: Action }) {
  const [v, setV] = useState(start)
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="grid gap-8 rounded-2xl border border-border bg-card p-8 md:grid-cols-2 md:p-12">
          <label className="block text-sm font-semibold text-foreground">{label}
            <span className="mt-2 block font-display text-4xl">{v.toLocaleString()} {unit}</span>
            <input type="range" min={min} max={max} value={v} onChange={e => setV(Number(e.target.value))} className="mt-6 w-full accent-[hsl(var(--primary))]" />
          </label>
          <div><p className="text-sm text-muted-foreground">{resultLabel}</p><p className="mt-2 font-display text-6xl font-semibold text-primary">{prefix}{Math.round(v * rate).toLocaleString()}</p><div className="mt-6"><Go action={cta} /></div></div>
        </div>
      </div>
    </section>
  )
}

export function CountdownBand({ title, until, cta, ended = 'This offer has ended.' }: { title: string; until: string; cta?: Action; ended?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  const left = Math.max(0, new Date(until).getTime() - now)
  const parts = [['Days', Math.floor(left / 86400000)], ['Hours', Math.floor(left / 3600000) % 24], ['Minutes', Math.floor(left / 60000) % 60], ['Seconds', Math.floor(left / 1000) % 60]] as [string, number][]
  return (
    <section className="bg-primary py-16 text-primary-foreground">
      <div className={WRAP + ' flex flex-wrap items-center justify-between gap-8'}>
        <h2 className="font-display text-3xl font-semibold">{left ? title : ended}</h2>
        {left ? <div className="flex gap-3" role="timer">{parts.map(([name, n]) => <div key={name} className="w-20 rounded-lg bg-black/20 py-3 text-center"><span className="block font-display text-3xl tabular-nums">{String(n).padStart(2, '0')}</span><span className="text-xs opacity-80">{name}</span></div>)}</div> : null}
        {left && cta ? <a href={cta.href || '#'} onClick={jump(cta)} className={'rounded-md bg-background px-6 py-3.5 text-sm font-semibold text-foreground ' + FOCUS}>{cta.label}</a> : null}
      </div>
    </section>
  )
}

export function JoinBand({ title, text, button = 'Join', onJoin }: { title: string; text?: string; button?: string; onJoin?: (email: string) => Promise<unknown> | void }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!onJoin) { setState('failed'); return }
    try { await onJoin(email); setState('done') } catch { setState('failed') }
  }
  return (
    <section className="relative overflow-hidden bg-black py-24">
      <div className="absolute inset-0 opacity-80"><AmbientScene seed={13} /></div>
      <div className={WRAP + ' relative text-center'}>
        <h2 className={DISPLAY + ' text-white'}>{title}</h2>
        {text ? <p className="mx-auto mt-4 max-w-lg text-white/80">{text}</p> : null}
        {state === 'done' ? <p role="status" className="mt-8 text-lg font-semibold text-white">You are on the list.</p> : (
          <form onSubmit={submit} className="mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row">
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Your email" className="flex-1 rounded-md border border-white/30 bg-white/10 px-4 py-3 text-white placeholder:text-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" />
            <button type="submit" className={SOLID}>{button}</button>
          </form>
        )}
        {state === 'failed' ? <p role="alert" className="mt-3 text-sm text-white">Sign-ups are not connected yet.</p> : null}
      </div>
    </section>
  )
}

export function TeamSpotlight({ title, people }: { title: string; people: { name: string; role: string; bio: string; image?: string }[] }) {
  const [at, setAt] = useState(0)
  const p = people[at]
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} />
        <div className="grid items-center gap-10 md:grid-cols-[0.8fr_1.2fr]">
          <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-muted">
            <AnimatePresence><motion.div key={at} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}><Media image={p.image} alt={p.name} seed={at + 101} /></motion.div></AnimatePresence>
          </div>
          <div>
            <p className="font-display text-2xl leading-relaxed text-foreground">{p.bio}</p>
            <ul className="mt-10 divide-y divide-border border-y border-border">
              {people.map((person, i) => <li key={person.name}><button type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={'flex w-full items-center justify-between py-4 text-left ' + FOCUS}><span className={'text-lg font-semibold ' + (i === at ? 'text-primary' : 'text-foreground')}>{person.name}</span><span className="text-sm text-muted-foreground">{person.role}</span></button></li>)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

/** A shop's list the way the counter is laid out. A price shows only where one was given. */
export function PriceList({ title, text, groups, note }: { title: string; text?: string; groups: { name: string; items: { name: string; unit?: string; price?: string }[] }[]; note?: string }) {
  return (
    <section className="bg-background py-24">
      <div className={WRAP}>
        <Head title={title} text={text} />
        <div className="grid gap-x-14 gap-y-12 md:grid-cols-2">
          {groups.map(group => (
            <Rise key={group.name}>
              <h3 className="border-b-2 border-primary pb-2 font-display text-2xl font-semibold text-foreground">{group.name}</h3>
              <ul>
                {group.items.map(item => (
                  <li key={item.name} className="flex items-baseline gap-3 border-b border-border py-3">
                    <span className="font-medium text-foreground">{item.name}</span>
                    {item.unit ? <span className="text-sm text-muted-foreground">{item.unit}</span> : null}
                    <span aria-hidden className="mx-1 flex-1 border-b border-dotted border-border" />
                    {item.price ? <span className="font-semibold tabular-nums text-foreground">{item.price}</span> : null}
                  </li>
                ))}
              </ul>
            </Rise>
          ))}
        </div>
        {note ? <p className="mt-8 text-sm text-muted-foreground">{note}</p> : null}
      </div>
    </section>
  )
}

export function NameRiver({ title, names }: { title?: string; names: string[] }) {
  return (
    <section className="overflow-hidden border-y border-border bg-background py-12">
      {title ? <p className={WRAP + ' mb-6 text-sm text-muted-foreground'}>{title}</p> : null}
      <River seconds={30}>{names.map(n => <span key={n} className="px-8 font-display text-3xl font-semibold text-muted-foreground">{n}</span>)}</River>
    </section>
  )
}
`

export const WYBER_IMMERSIVE_FILES: Record<string, string> = {
  [WYBER_IMMERSIVE_PATH]: WYBER_IMMERSIVE_SOURCE,
}
