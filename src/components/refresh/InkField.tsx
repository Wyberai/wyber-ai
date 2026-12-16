'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react'
import { InkShader } from './InkShader'

/**
 * The hero background, on the GPU's compute pipeline: about 100,000 ink particles driven by a curl-noise flow field and the
 * pointer, updated in a WebGPU COMPUTE shader (no per-particle JavaScript), drawn as instanced quads into an accumulation
 * texture that fades a little each frame so every particle leaves a trail, then blitted to the canvas. WebGPU is in
 * Chrome, Edge, Safari 26 and Firefox on Windows. Anywhere it is missing, or anything fails, this renders the WebGL2 ink
 * shader (InkShader) instead, and below that the CSS paper is already a finished page. Reduced motion: one still frame.
 * `data-engine` on the canvas says which path is running.
 */
const COUNT = 70_000
const WGSL = /* wgsl */ `
struct U { res: vec2f, time: f32, dt: f32, ptr: vec2f, ptrK: f32, count: f32, paper: vec4f, ink: vec4f, blue: vec4f, fade: f32, scroll: f32, vel: f32, sdy: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> P: array<vec4f>;
@group(1) @binding(0) var<storage, read> PR: array<vec4f>;

fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1, 0)), f.x), mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), f.x), f.y);
}
fn field(p: vec2f) -> f32 { return vnoise(p) * 0.65 + vnoise(p * 2.1 + vec2f(7.3, 1.7)) * 0.35; }
fn curl(p: vec2f) -> vec2f {
  let e = 0.02;
  let a = field(p + vec2f(0, e)) - field(p - vec2f(0, e));
  let b = field(p + vec2f(e, 0)) - field(p - vec2f(e, 0));
  return vec2f(a, -b) / (2.0 * e);
}

@compute @workgroup_size(64)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (f32(i) >= u.count) { return; }
  var p = P[i];
  let q = p.xy / u.res.y * 2.4 + vec2f(u.time * 0.04, u.time * 0.015 + u.scroll * 7.0);
  var v = p.zw * 0.93 + curl(q) * (0.16 + u.vel * 0.55);
  let d = p.xy - u.ptr;
  let r2 = dot(d, d);
  v += normalize(d + vec2f(0.001)) * (u.ptrK * 2600.0 / (r2 * 0.05 + 900.0));
  var np = p.xy + v * 1.15 * u.dt * 60.0;
  // depth: each particle slides against the scroll at its own rate, so the field has parallax as you read
  np.y = np.y - u.sdy * (0.25 + hash(vec2f(f32(i), 9.0)) * 0.75);
  if (np.x < 0.0) { np.x += u.res.x; } if (np.x > u.res.x) { np.x -= u.res.x; }
  if (np.y < 0.0) { np.y += u.res.y; } if (np.y > u.res.y) { np.y -= u.res.y; }
  P[i] = vec4f(np, v);
}

struct VOut { @builtin(position) pos: vec4f, @location(0) col: vec4f, @location(1) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var quad = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  let p = PR[ii];
  let sz = (0.7 + hash(vec2f(f32(ii), 1.0)) * 0.9) * (u.res.y / 900.0);
  let px = p.xy + quad[vi] * sz;
  var o: VOut;
  o.pos = vec4f(px.x / u.res.x * 2.0 - 1.0, 1.0 - px.y / u.res.y * 2.0, 0, 1);
  let speed = length(p.zw);
  let blue = hash(vec2f(f32(ii), 3.0)) > 0.94;
  var c = select(vec4f(mix(u.paper.rgb, u.ink.rgb, 0.7), 1.0), u.blue, blue);
  c.a = clamp(0.05 + speed * 0.22, 0.04, 0.30) * select(0.55, 0.8, blue) * (1.0 + u.vel * 0.9) * (1.0 - 0.5 * smoothstep(0.0, 0.05, u.scroll));
  o.col = c; o.uv = quad[vi];
  return o;
}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let d = length(in.uv);
  if (d > 1.0) { discard; }
  return vec4f(in.col.rgb, in.col.a * (1.0 - d * 0.4));
}

@vertex fn vsq(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var t = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  return vec4f(t[vi], 0, 1);
}
@fragment fn fsFade() -> @location(0) vec4f { return vec4f(u.paper.rgb, u.fade); }

@group(0) @binding(2) var accum: texture_2d<f32>;
@fragment fn fsBlit(@builtin(position) pos: vec4f) -> @location(0) vec4f { return textureLoad(accum, vec2i(pos.xy), 0); }
`

function toRgb(css: string): [number, number, number] {
  const c = document.createElement('canvas'); c.width = c.height = 1
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.fillStyle = '#000'; x.fillStyle = css; x.fillRect(0, 0, 1, 1)
  const d = x.getImageData(0, 0, 1, 1).data
  return [d[0] / 255, d[1] / 255, d[2] / 255]
}

export function InkField() {
  const [engine, setEngine] = useState<'probing' | 'webgpu' | 'webgl'>('probing')
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const gpu = (navigator as any).gpu
    if (!gpu) { setEngine('webgl'); return }
    gpu.requestAdapter().then((a: any) => setEngine(a ? 'webgpu' : 'webgl')).catch(() => setEngine('webgl'))
  }, [])

  useEffect(() => {
    if (engine !== 'webgpu') return
    const cv = ref.current; if (!cv) return
    let dead = false
    let raf = 0
    const cleanups: (() => void)[] = []
    ;(async () => {
      try {
        const adapter = await (navigator as any).gpu.requestAdapter()
        const device = await adapter.requestDevice()
        const ctx: any = cv.getContext('webgpu'); if (!ctx) throw new Error('no webgpu context')
        const format = (navigator as any).gpu.getPreferredCanvasFormat()
        ctx.configure({ device, format, alphaMode: 'opaque' })
        const mod = device.createShaderModule({ code: WGSL })
        const root = cv.closest('.rf') as HTMLElement
        const colours = () => {
          const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;visibility:hidden'; root.appendChild(probe)
          const get = (v: string) => { probe.style.color = `var(${v})`; return toRgb(getComputedStyle(probe).color) }
          const out = { paper: get('--rf-paper'), ink: get('--rf-ink'), blue: get('--rf-blue') }; probe.remove(); return out
        }
        let col = colours()
        const ubuf = device.createBuffer({ size: 128, usage: 0x40 | 0x08 })
        const pbuf = device.createBuffer({ size: COUNT * 16, usage: 0x80 | 0x08 })
        let w = 2, h = 2
        let accum: any = null, blitBg: any = null, init = false
        const bglU = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 1 | 2, buffer: { type: 'uniform' } }] })
        const bglPR = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } }] })
        const bglBlit = device.createBindGroupLayout({ entries: [{ binding: 2, visibility: 2, texture: { sampleType: 'unfilterable-float' } }] })
        const bglCompute = device.createBindGroupLayout({ entries: [
          { binding: 0, visibility: 4, buffer: { type: 'uniform' } },
          { binding: 1, visibility: 4, buffer: { type: 'storage' } },
        ] })
        const layout = (b: any[]) => device.createPipelineLayout({ bindGroupLayouts: b })
        const compute = device.createComputePipeline({ layout: layout([bglCompute]), compute: { module: mod, entryPoint: 'cs' } })
        const blend = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } }
        const drawP = device.createRenderPipeline({ layout: layout([bglU, bglPR]), vertex: { module: mod, entryPoint: 'vs' }, fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba8unorm', blend }] }, primitive: { topology: 'triangle-list' } })
        const fadeP = device.createRenderPipeline({ layout: layout([bglU]), vertex: { module: mod, entryPoint: 'vsq' }, fragment: { module: mod, entryPoint: 'fsFade', targets: [{ format: 'rgba8unorm', blend }] }, primitive: { topology: 'triangle-list' } })
        const blitP = device.createRenderPipeline({ layout: layout([bglBlit]), vertex: { module: mod, entryPoint: 'vsq' }, fragment: { module: mod, entryPoint: 'fsBlit', targets: [{ format }] }, primitive: { topology: 'triangle-list' } })
        const cbg = device.createBindGroup({ layout: bglCompute, entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: { buffer: pbuf } }] })
        const ubg = device.createBindGroup({ layout: bglU, entries: [{ binding: 0, resource: { buffer: ubuf } }] })
        const pbg = device.createBindGroup({ layout: bglPR, entries: [{ binding: 0, resource: { buffer: pbuf } }] })
        device.addEventListener('uncapturederror', (ev: any) => console.error('[ink] webgpu:', ev.error?.message))

        const size = () => {
          const s = Math.min(devicePixelRatio || 1, 1.5)
          const nw = Math.max(2, Math.round(cv.clientWidth * s)), nh = Math.max(2, Math.round(cv.clientHeight * s))
          if (nw === w && nh === h && accum) return
          w = nw; h = nh; cv.width = w; cv.height = h
          accum?.destroy()
          accum = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: 0x10 | 0x04 })
          blitBg = device.createBindGroup({ layout: bglBlit, entries: [{ binding: 2, resource: accum.createView() }] })
          const data = new Float32Array(COUNT * 4)
          for (let i = 0; i < COUNT; i++) { data[i * 4] = Math.random() * w; data[i * 4 + 1] = Math.random() * h }
          device.queue.writeBuffer(pbuf, 0, data); init = false
        }
        size()
        const ro = new ResizeObserver(size); ro.observe(cv); cleanups.push(() => ro.disconnect())
        const mo = new MutationObserver(() => { col = colours(); init = false }); mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] }); cleanups.push(() => mo.disconnect())

        const m = { x: -9999, y: -9999, k: 0 }
        const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); const s = w / r.width; m.x = (e.clientX - r.left) * s; m.y = (e.clientY - r.top) * s; m.k = 1 }
        window.addEventListener('pointermove', move, { passive: true }); cleanups.push(() => window.removeEventListener('pointermove', move))

        const still = matchMedia('(prefers-reduced-motion: reduce)').matches
        let visible = true, last = performance.now(), t0 = last, frames = 0
        let lastY = scrollY, velS = 0
        const frame = (now: number) => {
          if (dead) return
          const dt = Math.min(0.05, (now - last) / 1000); last = now
          m.k *= 0.97
          const y = scrollY, dy = y - lastY; lastY = y
          velS += ((Math.min(1, Math.abs(dy) / 60)) - velS) * 0.12
          const room = Math.max(1, document.documentElement.scrollHeight - innerHeight)
          const sc = y / room, vel = velS, sdy = dy * (w / Math.max(1, cv.clientWidth))
          const u = new Float32Array(32)
          u.set([w, h, (now - t0) / 1000, dt, m.x, m.y, m.k, COUNT], 0)
          u.set([...col.paper, 1], 8); u.set([...col.ink, 1], 12); u.set([...col.blue, 1], 16)
          u[20] = 0.075
          u[21] = sc; u[22] = vel; u[23] = sdy
          device.queue.writeBuffer(ubuf, 0, u)
          const enc = device.createCommandEncoder()
          const cp = enc.beginComputePass(); cp.setPipeline(compute); cp.setBindGroup(0, cbg); cp.dispatchWorkgroups(Math.ceil(COUNT / 64)); cp.end()
          const rp = enc.beginRenderPass({ colorAttachments: [init
            ? { view: accum.createView(), loadOp: 'load', storeOp: 'store' }
            : { view: accum.createView(), clearValue: { r: col.paper[0], g: col.paper[1], b: col.paper[2], a: 1 }, loadOp: 'clear', storeOp: 'store' }] })
          init = true
          rp.setPipeline(fadeP); rp.setBindGroup(0, ubg); rp.draw(3)
          rp.setPipeline(drawP); rp.setBindGroup(0, ubg); rp.setBindGroup(1, pbg); rp.draw(6, COUNT)
          rp.end()
          const bp = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] })
          bp.setPipeline(blitP); bp.setBindGroup(0, blitBg); bp.draw(3); bp.end()
          device.queue.submit([enc.finish()])
          frames++
          if (frames === 2) cv.dataset.ready = '1'
          if (!still && visible && !document.hidden) raf = requestAnimationFrame(frame)
        }
        const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !still) { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame) } }); io.observe(cv); cleanups.push(() => io.disconnect())
        const vis = () => { if (!document.hidden && visible && !still) { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame) } }
        document.addEventListener('visibilitychange', vis); cleanups.push(() => document.removeEventListener('visibilitychange', vis))
        // a short warm-up so the still frame (reduced motion) already has structure
        if (still) { for (let i = 0; i < 90; i++) frame(t0 + i * 16) } else raf = requestAnimationFrame(frame)
        device.lost.then(() => { if (!dead) setEngine('webgl') })
        cleanups.push(() => { accum?.destroy(); ubuf.destroy(); pbuf.destroy(); device.destroy() })
      } catch (e) {
        if (!dead) setEngine('webgl')
      }
    })()
    return () => { dead = true; cancelAnimationFrame(raf); cleanups.forEach(f => f()) }
  }, [engine])

  if (engine === 'webgpu') return <canvas ref={ref} className="rf-ink" data-engine="webgpu" aria-hidden="true" />
  if (engine === 'webgl') return <InkShader />
  return <div className="rf-ink" aria-hidden="true" />
}
