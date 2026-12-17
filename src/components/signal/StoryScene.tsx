'use client'
import { Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { NOTES, type Note } from './story-notes'

/**
 * The 3D half of the homepage story: the messy notes drift in real depth, then turn edge-on and vanish as a real
 * WyberAi build rises into place. Driven by scroll progress (0 to 1) passed in from ScrollStory.
 * Plain WebGL through react-three-fiber (already a dependency). Only mounted when the browser supports scroll-driven CSS,
 * the visitor has not asked for reduced motion, and WebGL works; otherwise ScrollStory shows its DOM version.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const ease = (t: number) => t * t * (3 - 2 * t)
const seg = (p: number, a: number, b: number) => ease(clamp01((p - a) / (b - a)))

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}

function texFromCanvas(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function noteTextures(n: Note, family: string) {
  const W = 640, H = Math.round(W * (n.h / n.w))
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d')!
  roundRect(x, 2, 2, W - 4, H - 4, n.quote ? 36 : 8)
  x.fillStyle = n.bg; x.fill(); x.lineWidth = 3; x.strokeStyle = 'rgba(21,19,15,.18)'; x.stroke()
  x.fillStyle = '#15130f'; x.textBaseline = 'top'
  const pad = W * 0.07
  let y = pad * 0.9
  if (n.title) { x.font = `600 ${n.mono ? 32 : 40}px ${n.mono ? 'ui-monospace, monospace' : family}`; x.fillText(n.title, pad, y); y += (n.mono ? 52 : 62) }
  x.fillStyle = n.quote ? '#4b463c' : '#4b463c'
  x.font = `${n.mono ? 30 : 38}px ${n.mono ? 'ui-monospace, monospace' : family}`
  for (const l of n.lines) { x.fillText(l, pad, y); y += n.mono ? 46 : 54 }
  const alpha = document.createElement('canvas'); alpha.width = W; alpha.height = H
  const a = alpha.getContext('2d')!
  a.fillStyle = '#000'; a.fillRect(0, 0, W, H); roundRect(a, 2, 2, W - 4, H - 4, n.quote ? 36 : 8); a.fillStyle = '#fff'; a.fill()
  return { map: texFromCanvas(c), alpha: texFromCanvas(alpha, false) }
}

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 360
  const x = c.getContext('2d')!
  x.filter = 'blur(26px)'; roundRect(x, 70, 60, 372, 220, 26); x.fillStyle = 'rgba(21,19,15,.55)'; x.fill()
  return texFromCanvas(c, false)
}

function Scene({ progress, onReady }: { progress: { current: number }; onReady: () => void }) {
  const noteMeshes = useRef<(THREE.Mesh | null)[]>([])
  const group = useRef<THREE.Group>(null)
  const appMesh = useRef<THREE.Mesh>(null)
  const shadowMesh = useRef<THREE.Mesh>(null)
  const smooth = useRef(0)
  const [assets, setAssets] = useState<null | { notes: { map: THREE.Texture; alpha: THREE.Texture }[]; app: THREE.Texture; appAlpha: THREE.Texture; shadow: THREE.Texture }>(null)

  useEffect(() => {
    let dead = false
    const made: THREE.Texture[] = []
    ;(async () => {
      try { await document.fonts.ready } catch { /* ignore */ }
      const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'
      const notes = NOTES.map(n => noteTextures(n, family))
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = '/signal/builds/marrow-hero.png' })
      const c = document.createElement('canvas'); c.width = 1440; c.height = 860
      c.getContext('2d')!.drawImage(img, 0, 0, 1440, 860, 0, 0, 1440, 860)
      const app = texFromCanvas(c)
      const al = document.createElement('canvas'); al.width = 1440; al.height = 860
      const a = al.getContext('2d')!; a.fillStyle = '#000'; a.fillRect(0, 0, 1440, 860); roundRect(a, 0, 0, 1440, 860, 40); a.fillStyle = '#fff'; a.fill()
      const appAlpha = texFromCanvas(al, false)
      const shadow = shadowTexture()
      made.push(app, appAlpha, shadow, ...notes.flatMap(n => [n.map, n.alpha]))
      if (!dead) { setAssets({ notes, app, appAlpha, shadow }); onReady() }
    })().catch(() => { /* leave the DOM version in place */ })
    return () => { dead = true; made.forEach(t => t.dispose()) }
  }, [onReady])

  useFrame((state, dt) => {
    if (!assets) return
    smooth.current += (progress.current - smooth.current) * (1 - Math.exp(-7 * dt))
    const p = smooth.current, t = state.clock.elapsedTime
    const px = state.pointer.x, py = state.pointer.y
    if (group.current) { group.current.rotation.y += (px * 0.09 - group.current.rotation.y) * 0.06; group.current.rotation.x += (-py * 0.06 - group.current.rotation.x) * 0.06 }

    const pull = seg(p, 0.2, 0.4)
    const fade = seg(p, 0.28, 0.4)
    NOTES.forEach((n, i) => {
      const m = noteMeshes.current[i]; if (!m) return
      const mat = m.material as THREE.MeshBasicMaterial
      const drift = Math.sin(t * 0.7 + i * 1.7) * 0.06 * (1 - pull)
      m.position.set(n.pos[0] * (1 - pull), n.pos[1] * (1 - pull) + drift, n.pos[2] - pull * 1.4)
      m.rotation.z = n.rot * (1 - pull)
      m.rotation.y = pull * (i % 2 ? 1.5 : -1.5)
      m.scale.setScalar(1 - pull * 0.55)
      mat.opacity = 1 - fade
      m.visible = mat.opacity > 0.01
    })

    const up = seg(p, 0.66, 0.88)
    const show = seg(p, 0.66, 0.74)
    if (appMesh.current) {
      const mat = appMesh.current.material as THREE.MeshBasicMaterial
      appMesh.current.position.set(0, -2.6 * (1 - up) - 0.05, -3 * (1 - up))
      appMesh.current.rotation.x = 0.55 * (1 - up)
      appMesh.current.rotation.y = -0.4 * (1 - up)
      appMesh.current.scale.setScalar(0.82 + 0.18 * up)
      mat.opacity = show
      appMesh.current.visible = show > 0.01
    }
    if (shadowMesh.current) {
      const mat = shadowMesh.current.material as THREE.MeshBasicMaterial
      shadowMesh.current.position.set(0.05, -0.38 - 2.6 * (1 - up), -3.05 * (1 - up) - 0.1)
      shadowMesh.current.scale.setScalar((0.82 + 0.18 * up) * 1.0)
      mat.opacity = show * 0.5
      shadowMesh.current.visible = show > 0.01
    }
  })

  if (!assets) return null
  const AW = 5.9, AH = AW * (860 / 1440)
  return (
    <group ref={group}>
      <mesh ref={shadowMesh} visible={false}>
        <planeGeometry args={[AW * 1.25, AH * 1.25]} />
        <meshBasicMaterial map={assets.shadow} transparent opacity={0} depthWrite={false} />
      </mesh>
      {NOTES.map((n, i) => (
        <mesh key={n.id} ref={el => { noteMeshes.current[i] = el }} position={n.pos} rotation={[0, 0, n.rot]}>
          <planeGeometry args={[n.w, n.h]} />
          <meshBasicMaterial map={assets.notes[i].map} alphaMap={assets.notes[i].alpha} transparent side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
      <mesh ref={appMesh} visible={false}>
        <planeGeometry args={[AW, AH]} />
        <meshBasicMaterial map={assets.app} alphaMap={assets.appAlpha} transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}

export default function StoryScene({ progress, onReady }: { progress: { current: number }; onReady: () => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState(true)
  // Stop drawing when the story is off screen.
  useEffect(() => {
    const el = wrap.current; if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { rootMargin: '200px' })
    io.observe(el); return () => io.disconnect()
  }, [])
  return (
    <div ref={wrap} className="hn-gl-canvas" aria-hidden="true">
      <Canvas flat frameloop={live ? 'always' : 'never'} dpr={[1, 1.75]} camera={{ position: [0, 0, 10], fov: 28 }} gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}>
        <Scene progress={progress} onReady={onReady} />
      </Canvas>
    </div>
  )
}
