'use client'
import { useEffect, useRef } from 'react'

/**
 * The hero background: warm ink slowly bleeding through paper, drawn by a WebGL2 fragment shader (domain-warped
 * fractal noise). The pointer drops a ripple into it. It renders at half resolution (the noise is smooth, so nobody
 * can tell), stops when it is off screen or the tab is hidden, draws one still frame for visitors who prefer reduced
 * motion, and draws nothing at all where WebGL2 is missing: the CSS background underneath is already a finished page.
 * Colours come from the page's own tokens, so it follows the light and dark switch.
 */
const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT; uniform vec2 uM; uniform float uK; uniform float uS;
uniform vec3 uPaper, uInk, uBlue;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for(int i = 0; i < 5; i++){ v += a*n(p); p = p*2.02 + vec2(1.7, 9.2); a *= .5; } return v; }
void main(){
  vec2 p = (gl_FragCoord.xy - .5*uRes) / uRes.y;
  float t = uT * .045 + uS * 2.6;
  vec2 q = vec2(fbm(p*1.5 + t), fbm(p*1.5 + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p*1.5 + 3.*q + vec2(1.7, 9.2) + t*1.4), fbm(p*1.5 + 3.*q + vec2(8.3, 2.8) - t*1.1));
  float f = fbm(p*1.3 + 3.4*r);
  vec2 m = (uM*uRes - .5*uRes) / uRes.y;
  float d = length(p - m);
  f += uK * .32 * exp(-d*d*8.) * (.5 + .5*sin(d*26. - uT*2.2));
  float ink = smoothstep(.46, .80, f);
  float vein = smoothstep(.54, .56, f) - smoothstep(.56, .60, f);
  vec3 col = mix(uPaper, uInk, ink * .085 + vein * .10);
  col = mix(col, uBlue, smoothstep(.64, .92, f) * .20);
  o = vec4(col, 1.);
}`

function toRgb(css: string): [number, number, number] {
  const c = document.createElement('canvas'); c.width = c.height = 1
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.fillStyle = '#000'; x.fillStyle = css; x.fillRect(0, 0, 1, 1)
  const d = x.getImageData(0, 0, 1, 1).data
  return [d[0] / 255, d[1] / 255, d[2] / 255]
}

export function InkShader() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current; if (!cv) return
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })
    if (!gl) return
    const mk = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s }
    const pg = gl.createProgram()!
    gl.attachShader(pg, mk(gl.VERTEX_SHADER, VERT)); gl.attachShader(pg, mk(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pg)
    if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) return
    gl.useProgram(pg)
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pg, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = (n: string) => gl.getUniformLocation(pg, n)
    const uRes = U('uRes'), uT = U('uT'), uM = U('uM'), uK = U('uK'), uS = U('uS'), uPaper = U('uPaper'), uInk = U('uInk'), uBlue = U('uBlue')

    const root = cv.closest('.rf') as HTMLElement
    const colours = () => {
      const s = getComputedStyle(root)
      // Custom properties holding light-dark() are not resolved by getComputedStyle, so probe real properties.
      const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;visibility:hidden'
      root.appendChild(probe)
      const get = (v: string) => { probe.style.color = `var(${v})`; return toRgb(getComputedStyle(probe).color) }
      const out = { paper: get('--rf-paper'), ink: get('--rf-ink'), blue: get('--rf-blue') }
      probe.remove(); void s
      gl.uniform3f(uPaper, ...out.paper); gl.uniform3f(uInk, ...out.ink); gl.uniform3f(uBlue, ...out.blue)
    }
    const size = () => {
      const scale = 0.5 * Math.min(devicePixelRatio || 1, 1.5)
      const w = Math.max(2, Math.round(cv.clientWidth * scale)), h = Math.max(2, Math.round(cv.clientHeight * scale))
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
      gl.viewport(0, 0, w, h); gl.uniform2f(uRes, w, h)
    }
    colours(); size()
    const mo = new MutationObserver(() => { colours(); draw(last) })
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    const ro = new ResizeObserver(() => { size(); draw(last) }); ro.observe(cv)

    const m = { x: .6, y: .5, tx: .6, ty: .5, k: 0 }
    const move = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      m.tx = (e.clientX - r.left) / r.width; m.ty = 1 - (e.clientY - r.top) / r.height; m.k = 1
    }
    window.addEventListener('pointermove', move, { passive: true })

    let raf = 0, last = 0, running = false, visible = true
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    function draw(t: number) {
      last = t
      m.x += (m.tx - m.x) * .08; m.y += (m.ty - m.y) * .08; m.k *= .985
      gl!.uniform1f(uT, t / 1000 + 20); gl!.uniform2f(uM, m.x, m.y); gl!.uniform1f(uK, m.k); gl!.uniform1f(uS, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))
      gl!.drawArrays(gl!.TRIANGLES, 0, 3)
    }
    const loop = (t: number) => { draw(t); raf = requestAnimationFrame(loop) }
    const start = () => { if (!running && visible && !document.hidden && !still) { running = true; raf = requestAnimationFrame(loop) } }
    const stop = () => { running = false; cancelAnimationFrame(raf) }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop() }); io.observe(cv)
    const vis = () => (document.hidden ? stop() : start()); document.addEventListener('visibilitychange', vis)
    draw(0); start()
    return () => { stop(); io.disconnect(); ro.disconnect(); mo.disconnect(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pointermove', move); gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }, [])
  return <canvas ref={ref} className="rf-ink" data-engine="webgl2" aria-hidden="true" />
}
