// @ts-nocheck
// Marketing website: varied hero, scroll motion, offer list, booking form, FAQ.
import React, { useEffect, useRef, useState } from 'react'
import { useScroll, useTransform, useMotionValue, useSpring } from 'framer-motion'
import * as C from './core'
const { motion, AnimatePresence } = C

// A spinning point cloud drawn on a canvas: depth without a 3D library.
function Orb({ seed }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current, g = el.getContext('2d'), r = C.rng(seed)
    const shape = Math.floor(r() * 4)
    const pts = Array.from({ length: 520 }, (_, i) => {
      const u = (i / 520) * Math.PI * 2 * 21, v = r() * Math.PI * 2
      if (shape === 0) { const z = r() * 2 - 1, a = Math.sqrt(1 - z * z); return [a * Math.cos(v), a * Math.sin(v), z] }
      if (shape === 1) return [(0.72 + 0.3 * Math.cos(v)) * Math.cos(u), 0.3 * Math.sin(v), (0.72 + 0.3 * Math.cos(v)) * Math.sin(u)]
      if (shape === 2) return [0.6 * Math.cos(u / 3), (i / 260) - 1, 0.6 * Math.sin(u / 3)]
      return [((i % 26) / 13) - 1, 0.25 * Math.sin((i % 26) / 3 + Math.floor(i / 26) / 2), (Math.floor(i / 26) / 10) - 1]
    })
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0, t = 0.6, mx = 0
    const move = (e) => (mx = e.clientX / window.innerWidth - 0.5)
    window.addEventListener('pointermove', move)
    const draw = () => {
      const w = (el.width = el.clientWidth * 2), h = (el.height = el.clientHeight * 2)
      const style = getComputedStyle(el)
      const a = style.getPropertyValue('--acc'), b = style.getPropertyValue('--acc2')
      t += 0.004
      for (let i = 0; i < pts.length; i++) {
        const [x, y, z] = pts[i]
        const rx = x * Math.cos(t + mx) - z * Math.sin(t + mx), rz = x * Math.sin(t + mx) + z * Math.cos(t + mx)
        const s = 1 / (2.4 - rz)
        g.globalAlpha = 0.5 + (rz + 1) * 0.25
        g.fillStyle = i % 3 ? a : b
        g.beginPath(); g.arc(w / 2 + rx * s * w * 0.8, h / 2 + (y * Math.cos(0.4) - rz * Math.sin(0.4) * 0.4) * s * w * 0.8, s * 17, 0, 7); g.fill()
      }
      if (!still) frame = requestAnimationFrame(draw)
    }
    draw()
    return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', move) }
  }, [])
  return <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden="true" />
}

function Magnet({ children, ...p }) {
  const x = useSpring(useMotionValue(0)), y = useSpring(useMotionValue(0))
  return <motion.button {...p} style={{ x, y, ...p.style }} whileTap={{ scale: 0.95 }} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - b.x - b.width / 2) * 0.25); y.set((e.clientY - b.y - b.height / 2) * 0.4) }} onPointerLeave={() => { x.set(0); y.set(0) }}>{children}</motion.button>
}

const Reveal = ({ d, i = 0, children, ...p }) => (
  <motion.div initial={C.move(d).initial} whileInView={C.move(d).animate} viewport={{ once: true, amount: 0.2 }} transition={{ ...C.move(d, i).transition }} {...p}>{children}</motion.div>
)

export default function Site({ spec }) {
  const d = spec.design
  // What the site offers comes from the spec, so editing spec.json changes it.
  const data = { rows: React.useMemo(() => C.sample(spec), []) }
  const price = C.fieldOf(spec, 'money')
  const [sent, setSent] = useState(null)
  const [faq, setFaq] = useState(0)
  const [chosen, setChosen] = useState('')
  const { scrollYProgress, scrollY } = useScroll()
  const drift = useTransform(scrollY, [0, 700], [0, 120])
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  const words = spec.tagline.split(' ')
  const Title = (
    <h1 style={{ fontSize: d.hero === 'giant' ? 'clamp(44px,10vw,132px)' : 'clamp(38px,6vw,76px)' }}>
      {words.map((w, i) => (
        <span key={i} style={{ display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', paddingBottom: '.08em', marginRight: '.24em' }}>
          <motion.span style={{ display: 'inline-block' }} initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ delay: i * 0.07, type: 'spring', stiffness: 130, damping: 20 }}>{w}</motion.span>
        </span>
      ))}
    </h1>
  )
  const Buttons = (
    <div className="row" style={{ justifyContent: d.hero === 'centre' || d.hero === 'giant' ? 'center' : 'flex-start' }}>
      <Magnet className="btn primary" onClick={() => go('book')}>{spec.verb || 'Book now'}</Magnet>
      <button className="btn" onClick={() => go('offer')}>See {spec.plural.toLowerCase()}</button>
    </div>
  )
  const Intro = <p className="mute" style={{ fontSize: 18, maxWidth: 520, marginInline: d.hero === 'centre' || d.hero === 'giant' ? 'auto' : 0 }}>{spec.about}</p>
  const wrap = { maxWidth: d.width, margin: '0 auto', padding: '0 clamp(18px,4vw,40px)' }
  const two = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(380px,100%),1fr))', gap: 40, alignItems: 'center' }

  const Hero = {
    split: <div style={two}><div className="stack">{Title}{Intro}{Buttons}</div><div style={{ height: 'min(70vh,520px)' }}><Orb seed={spec.slug} /></div></div>,
    flip: <div style={two}><motion.div style={{ y: drift, borderRadius: 'var(--r)', overflow: 'hidden', height: 'min(66vh,500px)' }}><C.Art seed={spec.slug} /></motion.div><div className="stack">{Title}{Intro}{Buttons}</div></div>,
    centre: <div className="stack" style={{ textAlign: 'center', alignItems: 'center' }}>{Title}{Intro}{Buttons}<div style={{ height: 340, width: '100%' }}><Orb seed={spec.slug} /></div></div>,
    giant: <div className="stack" style={{ textAlign: 'center', position: 'relative' }}><div style={{ position: 'absolute', inset: 0, opacity: 0.45 }}><Orb seed={spec.slug} /></div><div className="stack" style={{ position: 'relative' }}>{Title}{Intro}{Buttons}</div></div>,
    mosaic: <div className="stack">{Title}<div style={two}>{Intro}{Buttons}</div><div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12, height: 320 }}>{[0, 1, 2].map((i) => <motion.div key={i} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.12 }} whileHover={{ scale: 1.02 }} style={{ borderRadius: 'var(--r)', overflow: 'hidden' }}><C.Art seed={spec.slug + i} /></motion.div>)}</div></div>,
    stack: (
      <div style={two}>
        <div className="stack">{Title}{Intro}{Buttons}</div>
        <div style={{ position: 'relative', height: 420 }}>
          {data.rows.slice(0, 3).map((r, i) => (
            <motion.div key={r.id} drag dragSnapToOrigin initial={{ rotate: 0, y: 60, opacity: 0 }} animate={{ rotate: (i - 1) * 7, y: i * 26, x: i * 30, opacity: 1 }} transition={{ delay: i * 0.14, type: 'spring' }} className="card" style={{ position: 'absolute', width: '72%', cursor: 'grab', background: 'var(--panel)' }}>
              <div className="cover"><C.Art seed={spec.slug + r.title} /></div><h3 style={{ marginTop: 10 }}>{r.title}</h3>
            </motion.div>
          ))}
        </div>
      </div>
    ),
  }[d.hero]

  const Offer = d.offer === 'rows' ? (
    <div>{data.rows.slice(0, 6).map((r, i) => (
      <Reveal d={d} i={i} key={r.id}><motion.button whileHover={{ x: 14 }} onClick={() => { setChosen(r.title); go('book') }} className="between" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--line)', padding: '22px 0', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}><h2>{r.title}</h2><b>{price ? C.money(spec, r[price.key]) : '→'}</b></motion.button></Reveal>
    ))}</div>
  ) : d.offer === 'marquee' ? (
    <div style={{ overflow: 'hidden' }}>
      <motion.div style={{ display: 'flex', gap: 16, width: 'max-content' }} animate={{ x: ['0%', '-50%'] }} transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}>
        {[...data.rows.slice(0, 8), ...data.rows.slice(0, 8)].map((r, i) => (
          <button key={i} onClick={() => { setChosen(r.title); go('book') }} className="card" style={{ width: 260, textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}><div className="cover"><C.Art seed={spec.slug + r.title} /></div><h3 style={{ marginTop: 10 }}>{r.title}</h3><span className="mute">{price ? C.money(spec, r[price.key]) : ''}</span></button>
        ))}
      </motion.div>
    </div>
  ) : (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))' }}>
      {data.rows.slice(0, 6).map((r, i) => (
        <Reveal d={d} i={i} key={r.id}>
          <motion.button whileHover={{ y: -8, rotate: d.offer === 'tilt' ? (i % 2 ? 1.5 : -1.5) : 0 }} onClick={() => { setChosen(r.title); go('book') }} className="card" style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
            <div className="cover"><C.Art seed={spec.slug + r.title} /></div>
            <div className="between" style={{ marginTop: 12 }}><h3>{r.title}</h3><b>{price ? C.money(spec, r[price.key]) : ''}</b></div>
          </motion.button>
        </Reveal>
      ))}
    </div>
  )

  const book = (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    setSent(f)
    if (typeof window !== 'undefined' && window.__WYBER_SERVER__) fetch('/api/enquiries', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) }).catch(() => {})
  }

  return (
    <C.Root design={d}>
      <motion.div style={{ scaleX: scrollYProgress, transformOrigin: '0 0', position: 'fixed', top: 0, left: 0, right: 0, height: 3, background: 'var(--acc)', zIndex: 40 }} />
      <header style={{ position: 'sticky', top: d.layout === 'dock' ? 10 : 0, zIndex: 30, maxWidth: d.layout === 'dock' ? 'min(760px,94%)' : 'none', margin: '0 auto', background: 'color-mix(in oklab,var(--bg) 82%,transparent)', backdropFilter: 'blur(14px)', borderBottom: '1px solid var(--line)', borderRadius: d.layout === 'dock' ? 'var(--r)' : 0 }}>
        <div className="between" style={{ padding: '12px clamp(16px,4vw,40px)', justifyContent: d.layout === 'center' ? 'center' : 'space-between' }}>
          <b style={{ font: `${d.weight} 22px var(--fd)` }}>{spec.name}</b>
          <nav className="row">
            {[['offer', spec.plural], ['how', 'How it works'], ['faq', 'Questions']].map(([id, label]) => <button key={id} className="btn ghost sm hide-s" onClick={() => go(id)}>{label}</button>)}
            <button className="btn primary sm" onClick={() => go('book')}>{spec.verb || 'Book now'}</button>
          </nav>
        </div>
      </header>
      <section style={{ ...wrap, paddingTop: 'calc(70px*var(--sp))', paddingBottom: 'calc(70px*var(--sp))' }}>{Hero}</section>
      <section id="offer" style={{ ...wrap, paddingBottom: 90 }}><Reveal d={d}><h2 style={{ marginBottom: 24 }}>{spec.plural}</h2></Reveal>{Offer}</section>
      <section id="how" style={{ background: 'var(--raise)', padding: '70px 0' }}>
        <div style={wrap}>
          <h2 style={{ marginBottom: 24 }}>How it works</h2>
          <div className="grid">
            {spec.stages.map((s, i) => <Reveal d={d} i={i} key={s} className="card"><div className="num" style={{ color: 'var(--acc)' }}>{i + 1}</div><h3>{s}</h3></Reveal>)}
          </div>
        </div>
      </section>
      <section id="book" style={{ ...wrap, padding: '80px clamp(18px,4vw,40px)' }}>
        <div style={two}>
          <Reveal d={d}><h2>{spec.verb || 'Book now'}</h2><p className="mute" style={{ marginTop: 10 }}>Tell us what you need and when. We reply to confirm.</p></Reveal>
          <AnimatePresence mode="wait">
            {sent ? (
              <motion.div key="ok" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card stack" role="status">
                <h3>Thank you, {sent.name}.</h3><p>Your request for {sent.item} is in.</p>
                <button className="btn" onClick={() => setSent(null)}>Send another</button>
              </motion.div>
            ) : (
              <motion.form key="form" exit={{ opacity: 0 }} className="card stack" onSubmit={book}>
                <select name="item" aria-label={spec.noun} value={chosen || data.rows[0]?.title} onChange={(e) => setChosen(e.target.value)}>{data.rows.map((r) => <option key={r.id}>{r.title}</option>)}</select>
                <input name="name" required placeholder="Your name" />
                <input name="contact" required placeholder="Email or phone" />
                <input name="date" type="date" aria-label="Date" defaultValue={C.day(2)} />
                <button className="btn primary">Send request</button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </section>
      <section id="faq" style={{ ...wrap, maxWidth: 760, paddingBottom: 80 }}>
        <h2 style={{ marginBottom: 16 }}>Questions</h2>
        {[['How do I pay?', 'You pay once your request is confirmed. Online payment switches on when the owner adds their payment keys.'], ['Can I change my booking?', 'Yes. Reply to the confirmation and we will move it.'], ['How quickly will I hear back?', 'Usually the same working day.']].map(([q, a], i) => (
          <div key={q} style={{ borderTop: '1px solid var(--line)' }}>
            <button onClick={() => setFaq(faq === i ? -1 : i)} aria-expanded={faq === i} className="between" style={{ width: '100%', background: 'none', border: 0, color: 'inherit', font: '600 16px var(--fb)', padding: '16px 0', cursor: 'pointer' }}>{q}<motion.span animate={{ rotate: faq === i ? 45 : 0 }}>+</motion.span></button>
            <AnimatePresence>{faq === i && <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mute" style={{ overflow: 'hidden' }}><span style={{ display: 'block', paddingBottom: 16 }}>{a}</span></motion.p>}</AnimatePresence>
          </div>
        ))}
      </section>
      <footer style={{ borderTop: '1px solid var(--line)', padding: 28, textAlign: 'center' }} className="mute">{spec.name} · {spec.tagline}</footer>
    </C.Root>
  )
}
