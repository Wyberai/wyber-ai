// @ts-nocheck
// Turns a design record into the CSS of one app. Every visual decision comes
// from the design axes, so two apps with different axes cannot look the same.

export function fontHref(d) {
  const f = (n) => 'family=' + n.replace(/ /g, '+') + ':wght@400;500;600;700'
  return 'https://fonts.googleapis.com/css2?' + [d.display, d.body].map(f).join('&') + '&display=swap'
}

export function tokens(d) {
  const h = d.hue
  const h2 = (h + d.shift) % 360
  const c = d.chroma
  if (d.mode === 'dark') return {
    bg: `oklch(0.17 ${c * 0.12} ${h})`, panel: `oklch(0.215 ${c * 0.14} ${h})`, raise: `oklch(0.26 ${c * 0.16} ${h})`,
    ink: `oklch(0.95 0.01 ${h})`, mute: `oklch(0.74 0.025 ${h})`, line: `oklch(0.34 ${c * 0.2} ${h})`,
    acc: `oklch(0.8 ${c} ${h})`, on: `oklch(0.18 0.03 ${h})`, acc2: `oklch(0.78 ${c} ${h2})`,
  }
  const tint = d.mode === 'tint' ? 0.045 : 0.006
  return {
    bg: `oklch(${d.mode === 'tint' ? 0.945 : 0.98} ${tint} ${h})`, panel: `oklch(0.995 ${tint / 5} ${h})`, raise: `oklch(0.955 ${tint} ${h})`,
    ink: `oklch(0.22 0.035 ${h})`, mute: `oklch(0.47 0.035 ${h})`, line: `oklch(0.885 ${tint + 0.01} ${h})`,
    acc: `oklch(0.5 ${c} ${h})`, on: `oklch(0.99 0.01 ${h})`, acc2: `oklch(0.55 ${c} ${h2})`,
  }
}

const SURFACE = {
  line: 'border:1px solid var(--line);',
  soft: 'border:1px solid transparent;box-shadow:0 1px 2px rgb(0 0 0/.05),0 10px 30px -12px rgb(0 0 0/.18);',
  glass: 'border:1px solid color-mix(in oklab,var(--ink) 10%,transparent);background:color-mix(in oklab,var(--panel) 68%,transparent);backdrop-filter:blur(16px);',
  block: 'border:2px solid var(--ink);box-shadow:4px 4px 0 var(--ink);',
  tonal: 'border:0;background:var(--raise);',
  edge: 'border:1px solid var(--line);border-top:3px solid var(--acc);',
}

const PATTERN = {
  none: '',
  grid: 'background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:44px 44px;',
  dots: 'background-image:radial-gradient(var(--line) 1.2px,transparent 1.3px);background-size:20px 20px;',
  aurora: 'background-image:radial-gradient(60% 50% at 12% 0%,color-mix(in oklab,var(--acc) 24%,transparent),transparent),radial-gradient(50% 45% at 100% 10%,color-mix(in oklab,var(--acc2) 22%,transparent),transparent);',
  stripes: 'background-image:repeating-linear-gradient(135deg,transparent 0 14px,color-mix(in oklab,var(--line) 55%,transparent) 14px 15px);',
  rings: 'background-image:repeating-radial-gradient(circle at 100% 0,transparent 0 58px,color-mix(in oklab,var(--line) 70%,transparent) 58px 59px);',
}

export function css(d) {
  const t = tokens(d)
  const vars = Object.entries(t).map(([k, v]) => `--${k}:${v}`).join(';')
  return `
:root{${vars};--r:${d.radius}px;--rb:${Math.min(d.radius, 14)}px;--fd:'${d.display}',Georgia,serif;--fb:'${d.body}',system-ui,sans-serif;--sp:${d.density === 'airy' ? 1.25 : d.density === 'tight' ? 0.8 : 1}}
*{box-sizing:border-box;margin:0;padding:0}
html,body,#root{min-height:100%}
body{background:var(--bg);color:var(--ink);font:15px/1.55 var(--fb);-webkit-font-smoothing:antialiased}
.page{min-height:100vh;overflow-x:clip;${PATTERN[d.pattern]}background-attachment:fixed}
h1,h2,h3{font-family:var(--fd);line-height:1.1;letter-spacing:${d.track}em;text-wrap:balance;font-weight:${d.weight}}
h1{font-size:clamp(28px,4vw,46px)}h2{font-size:clamp(20px,2.4vw,30px)}h3{font-size:17px}
.label{font-size:12px;color:var(--mute);${d.caps ? 'text-transform:uppercase;letter-spacing:.09em;' : ''}}
.mute{color:var(--mute)}
.num{font-family:var(--fd);font-variant-numeric:tabular-nums;font-size:clamp(24px,3vw,38px);line-height:1.1}
.card{background:var(--panel);border-radius:var(--r);padding:calc(18px*var(--sp));${SURFACE[d.surface]}}
.btn{font:600 14px var(--fb);display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 18px;border-radius:var(--rb);border:1px solid var(--line);background:var(--panel);color:var(--ink);cursor:pointer;white-space:nowrap;transition:background .18s,border-color .18s,filter .18s}
.btn:hover{border-color:var(--acc)}
.btn.primary{background:var(--acc);color:var(--on);border-color:var(--acc)}.btn.primary:hover{filter:brightness(1.08)}
.btn.ghost{background:transparent;border-color:transparent}.btn.ghost:hover{background:var(--raise)}
.btn.sm{min-height:30px;padding:0 10px;font-size:12.5px}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
input,select,textarea{font:14px var(--fb);width:100%;min-height:42px;padding:8px 12px;border-radius:var(--rb);border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.chip{display:inline-block;font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:${d.radius ? 99 : 0}px;background:color-mix(in oklab,var(--acc) 14%,transparent);color:var(--ink);white-space:nowrap}
.row{display:flex;gap:calc(12px*var(--sp));align-items:center;flex-wrap:wrap}
.stack{display:flex;flex-direction:column;gap:calc(14px*var(--sp))}
.grid{display:grid;gap:calc(14px*var(--sp));grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.between{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th{text-align:left;font-weight:600;color:var(--mute);font-size:12px;padding:8px 10px;border-bottom:1px solid var(--line);cursor:pointer;white-space:nowrap}
td{padding:calc(10px*var(--sp)) 10px;border-bottom:1px solid var(--line);white-space:nowrap}
tbody tr{cursor:pointer}tbody tr:hover{background:var(--raise)}
.overlay{position:fixed;inset:0;background:rgb(0 0 0/.4);z-index:40}
.drawer{position:fixed;z-index:50;background:var(--panel);overflow:auto;padding:24px;box-shadow:0 0 60px rgb(0 0 0/.3)}
.drawer.right{top:0;right:0;bottom:0;width:min(440px,100%)}
.drawer.bottom{left:0;right:0;bottom:0;max-height:88vh;border-radius:var(--r) var(--r) 0 0;margin:0 auto;max-width:560px}
.drawer.center{left:50%;top:8vh;width:min(520px,94vw);max-height:84vh;margin-left:calc(min(520px,94vw)/-2);border-radius:var(--r)}
.toast{position:fixed;z-index:60;left:50%;bottom:90px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:var(--rb);font-size:13px;white-space:nowrap}
.cover{aspect-ratio:4/3;border-radius:calc(var(--r)*.7);position:relative;overflow:hidden}
@media (max-width:760px){.hide-s{display:none!important}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
`
}
