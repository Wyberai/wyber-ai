// Renders the UAE "free 1:1 build call" Meta ad creatives: three 4:5 statics (one per concept) and one 18 second 9:16 reel.
// Every claim in the copy is on the live /consult page (src/lib/uae-ads-claims.test.ts enforces it). Brand: the real files in
// Desktop/Wyber Ai/Brand Kit (lockup PNG, colour tokens, Inter + JetBrains Mono) embedded as data so nothing falls back silently.
// Usage: node scripts/uae-ads.mjs            -> source HTML, 3 statics, the reel MP4
//        node scripts/uae-ads.mjs stills     -> the statics and 7 reel stills only, for checking
// Out:   Desktop/Wyber Ai/UAE Ads  (override with UAE_ADS_OUT; brand kit folder with WYBER_BRAND_KIT)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT = path.resolve(process.env.UAE_ADS_OUT || path.join(os.homedir(), 'OneDrive', 'Desktop', 'Wyber Ai', 'UAE Ads'))
const KIT = process.env.WYBER_BRAND_KIT || path.join(os.homedir(), 'OneDrive', 'Desktop', 'Wyber Ai', 'Brand Kit')
const MONO = path.join(ROOT, 'public', 'space', 'JetBrainsMono-Bold.ttf')
const need = f => { if (!fs.existsSync(f)) { console.error('Missing brand/font file: ' + f); process.exit(1) } return f }
const b64 = f => fs.readFileSync(need(f)).toString('base64')

// Inter comes from Google Fonts, as in the other ad scripts (the Inter files bundled inside node_modules are rejected by
// Chrome, tested 5 Dec). The render checks that it really loaded, so a failure stops the script and never falls back quietly.
// JetBrains Mono is embedded from the repo's own copy.
const FONTS = `@font-face{font-family:'JetBrains Mono';font-weight:700;font-style:normal;src:url(data:font/ttf;base64,${b64(MONO)}) format('truetype')}`
const INTER_LINK = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800;900&display=block" rel="stylesheet">'
const LOCKUP = 'data:image/png;base64,' + b64(path.join(KIT, 'wyberai-lockup-on-dark.png'))

const page = mode => `<!doctype html><html><head><meta charset="utf-8">${INTER_LINK}<style>
${FONTS}
:root{--bg:#05060a;--raised:#0a0c14;--overlay:#10131f;--accent:#0ea5e9;--hot:#38bdf8;--dim:#0369a1;--text:#e6edf6;--tdim:#8b94a7;--tfaint:#545c6e;--line:rgba(230,237,246,.09)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--bg);color:var(--text);font-family:Inter,sans-serif;overflow:hidden}
.cv{position:relative;overflow:hidden;background:var(--bg)}
.glow{position:absolute;border-radius:50%;background:radial-gradient(closest-side,rgba(14,165,233,.20),transparent)}
.mono{font-family:'JetBrains Mono',monospace;font-weight:700;letter-spacing:.16em;text-transform:uppercase}
.pill{display:inline-block;border:1.5px solid rgba(56,189,248,.4);color:var(--hot);border-radius:12px;padding:12px 18px;font-size:22px;white-space:nowrap}
.lockup{display:block;height:92px;width:auto;margin-left:-14px}
h1,h2{font-weight:900;letter-spacing:-.04em;line-height:1.02}
em{font-style:normal;color:var(--accent)}
.card{background:var(--raised);border:1.5px solid var(--line);border-radius:30px;padding:30px 34px}
.cardhead{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:20px}
.cardhead .a{color:var(--hot)} .cardhead .b{color:var(--tfaint)}
.row{display:flex;align-items:flex-start;gap:24px;padding:16px 0;border-top:1.5px solid var(--line)}
.row:first-of-type{border-top:0}
.row .n{font-size:22px;color:var(--accent);padding-top:7px;min-width:42px}
.row .t{font-weight:800;font-size:33px;letter-spacing:-.025em;line-height:1.1}
.row .d{font-weight:500;font-size:25px;color:var(--tdim);margin-top:7px;line-height:1.3}
.row.hi{background:linear-gradient(90deg,rgba(14,165,233,.13),transparent);margin:0 -34px;padding:16px 34px;border-radius:18px;border-top-color:transparent}
.chip{display:inline-block;background:var(--accent);color:#04121c;font-weight:900;font-size:25px;letter-spacing:-.01em;border-radius:12px;padding:8px 16px;margin-top:10px}
.note{font-size:17px;color:var(--tfaint)}
/* static 4:5 */
#st{width:1080px;height:1350px;padding:64px 72px 60px;display:flex;flex-direction:column}
#st .top{display:flex;justify-content:space-between;align-items:center}
#st h1{margin-top:44px}
#st .sub{font-weight:500;font-size:34px;line-height:1.32;color:var(--tdim);margin-top:26px;max-width:900px}
#st .card{margin-top:auto}#st .sub{margin-bottom:34px}
#st .foot{display:flex;justify-content:space-between;align-items:center;margin-top:34px}
#st .foot b{font-weight:800;font-size:33px;letter-spacing:-.02em}
/* reel 9:16, text kept inside the safe area: 260px from the top, 380px from the bottom */
#rl{width:1080px;height:1920px}
.sc{position:absolute;left:0;top:0;width:1080px;height:1920px;padding:260px 80px 380px;opacity:0;display:flex;flex-direction:column;justify-content:center}
.sc .pillrow{margin-bottom:34px}
.big{font-size:90px}
.idea{font-weight:700;font-size:66px;letter-spacing:-.025em;line-height:1.2;min-height:420px}
.caret{display:inline-block;width:6px;height:66px;background:var(--hot);vertical-align:-9px;margin-left:4px}
.days{display:grid;grid-template-columns:repeat(7,1fr);gap:14px;margin-top:36px}
.day{text-align:center}
.day .dn{font-size:25px;color:var(--tdim);margin-bottom:14px}
.slot{background:var(--overlay);border:1.5px solid var(--line);border-radius:14px;padding:26px 0;margin-bottom:14px;font-weight:700;font-size:29px;color:var(--text)}
.slot.on{background:var(--accent);border-color:var(--accent);color:#04121c}
.done{margin-top:44px;display:inline-flex;gap:16px;align-items:center;background:rgba(14,165,233,.12);border:1.5px solid rgba(56,189,248,.45);border-radius:20px;padding:26px 34px;font-weight:800;font-size:42px;letter-spacing:-.02em;align-self:flex-start}
.tag{position:absolute;right:34px;top:30px}
.endl{height:210px;width:auto;align-self:flex-start;margin-left:-36px;margin-bottom:36px}#rl .row .t{font-size:44px}#rl .row .d{font-size:32px;margin-top:9px}#rl .row .n{font-size:27px;padding-top:11px;min-width:52px}#rl .card{padding:42px 46px}#rl .cardhead{font-size:25px;margin-bottom:10px}#rl .row{padding:26px 0;gap:30px}#rl .chip{font-size:34px;padding:10px 22px;margin-top:14px}#rl .pill{font-size:26px;padding:14px 22px}#rl .pillrow{margin-bottom:40px}
</style></head><body>
<div id="st" class="cv"></div><div id="rl" class="cv" style="display:none"></div>
<script>
var P=new URLSearchParams(location.search);var MODE=P.get('mode')||'${mode}';var C=P.get('c')||'1';
var LOCK='${LOCKUP}';
var CON={
 1:{h:'You have the<br>trade licence.<br><em>You do not have<br>the app yet.</em>',s:'Book a free 30-minute call. Get a written plan with a fixed price and a delivery date within 24 hours.',hi:0,f:76},
 2:{h:'One price.<br>One date.<br><em>In writing.</em>',s:'After a free 30-minute call you get one price and one delivery date, in writing, within 24 hours.',hi:2,f:106},
 3:{h:'Describe it.<br><em>Get it in writing.</em>',s:'You do not need a brief. Describe your idea in plain English on a free 30-minute call. Within 24 hours you get it in writing.',hi:-1,f:112}};
var ROWS=[['01','Your MVP, scoped','The smallest version worth building first'],['02','The tools it needs','Sign-in, a database, payments, email'],['03','A fixed price and a timeline','Agreed in writing before you spend anything']];
function planCard(hi,t0){var h='<div class="card" style="position:relative"><div class="cardhead mono"><span class="a">Example plan</span><span class="b">Within 24 hours</span></div>';
 for(var i=0;i<3;i++){var r=ROWS[i];var at=t0!=null?' data-in="'+(t0+i*1.5)+'"':'';
  h+='<div class="row'+(i===hi?' hi':'')+'"'+at+'><div class="n mono">'+r[0]+'</div><div><div class="t">'+r[1]+'</div><div class="d">'+r[2]+'</div>'+(i===2?'<span class="chip">$399 &middot; about AED 1,465</span>':'')+'</div></div>'}
 return h+'</div>'}
function clamp(x){return Math.max(0,Math.min(1,x))}function ease(p){return 1-Math.pow(1-p,3)}
if(MODE==='static'){var c=CON[C];var st=document.getElementById('st');
 st.innerHTML='<div class="glow" style="width:1100px;height:1100px;right:-480px;top:-380px"></div>'+
 '<div class="top" style="position:relative"><img class="lockup" src="'+LOCK+'"><span class="pill mono">Free &middot; 30 min &middot; Google Meet</span></div>'+
 '<h1 style="position:relative;font-size:'+c.f+'px">'+c.h+'</h1><p class="sub" style="position:relative">'+c.s+'</p>'+
 '<div style="position:relative;margin-top:auto">'+planCard(c.hi)+'</div>'+
 '<div class="foot" style="position:relative"><b>Free. No card. No obligation.</b><span class="pill mono" style="font-size:24px;text-transform:none;letter-spacing:.05em">wyberai.com</span></div>'+
 '<div class="note mono" style="position:relative;margin-top:16px;letter-spacing:.1em">Example for illustration</div>';
 document.getElementById('rl').style.display='none';}
else{document.getElementById('st').style.display='none';var rl=document.getElementById('rl');rl.style.display='block';
 var IDEA='I run a salon in Dubai. I want clients to book a slot, and I want to see my day in one place.';
 var days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];var times=['10:00','12:30','15:00'];var cal='';
 for(var d=0;d<7;d++){cal+='<div class="day"><div class="dn mono">'+days[d]+'</div>';for(var s=0;s<3;s++){var pick=(d===3&&s===1);cal+='<div class="slot'+(pick?'" id="pick':'')+'">'+times[s]+'</div>'}cal+='</div>'}
 rl.innerHTML='<div class="glow" style="width:1500px;height:1500px;left:-200px;top:300px"></div>'+
 '<div class="sc" data-a="0" data-b="4.6"><div class="pillrow" data-in="0"><span class="pill mono">Built for UAE businesses</span></div><h2 class="big" data-in="0.1" style="margin-bottom:46px">Starting or running a business in the UAE? <em>Get the app it needs.</em></h2><div class="card" data-in="0.3"><div class="cardhead mono"><span class="a">Your idea</span></div><div class="idea"><span id="ty"></span><span class="caret" id="cr"></span></div></div></div>'+
 '<div class="sc" data-a="4.6" data-b="8.8"><div class="pillrow" data-in="4.7"><span class="pill mono">30 minutes &middot; Google Meet</span></div><h2 class="big" data-in="4.8">Pick a <em>time.</em></h2><div class="note mono" data-in="4.95" style="margin-top:18px;font-size:23px">Open Monday to Sunday &middot; Gulf time</div><div data-in="5.1">'+'<div class="days">'+cal+'</div></div><div class="done" data-in="7.4"><span style="color:var(--accent)">&#10003;</span> Booked on Google Meet</div></div>'+
 '<div class="sc" data-a="8.8" data-b="14.4"><div class="pillrow" data-in="8.9"><span class="pill mono">Within 24 hours</span></div><h2 class="big" data-in="9.0" style="margin-bottom:40px">You get it <em>in writing.</em></h2>'+planCard(-1,9.6)+'<div class="note mono" data-in="9.6" style="margin-top:18px;letter-spacing:.1em">Example for illustration</div></div>'+
 '<div class="sc" data-a="14.4" data-b="18"><img class="endl" data-in="14.5" src="'+LOCK+'"><h2 data-in="14.7" style="font-size:124px">Free 30-minute<br><em>call.</em></h2><p data-in="15.1" style="font-weight:500;font-size:44px;line-height:1.32;color:var(--tdim);margin-top:30px">A written plan, a fixed price and a timeline in 24 hours.</p><p data-in="15.4" style="font-weight:800;font-size:44px;margin-top:16px;letter-spacing:-.02em">No card. No obligation.</p><div data-in="15.8" style="margin-top:52px"><span class="pill mono" style="font-size:30px;padding:16px 24px;text-transform:none;letter-spacing:.05em">wyberai.com</span></div></div>';
 window.__DURATION=18;
 window.__seek=function(t){
  var scs=document.querySelectorAll('.sc');for(var i=0;i<scs.length;i++){var s=scs[i],a=+s.dataset.a,b=+s.dataset.b,F=0.35;var o=(a===0?1:clamp((t-a)/F))*(b>=18?1:clamp((b-t)/F));s.style.opacity=(t>=a&&t<=b)?o:0}
  var ins=document.querySelectorAll('[data-in]');for(var j=0;j<ins.length;j++){var e=ins[j];var p=ease(clamp((t-(+e.dataset.in))/0.5));e.style.opacity=p;e.style.transform='translateY('+((1-p)*26)+'px)'}
  var n=Math.floor(clamp((t-0.6)/2.2)*IDEA.length);document.getElementById('ty').textContent=IDEA.slice(0,n);document.getElementById('cr').style.opacity=(t<4.4&&Math.floor(t*2.4)%2===0)||(n<IDEA.length)?1:0;
  var pk=document.getElementById('pick');var q=clamp((t-6.7)/0.3);pk.className='slot'+(q>0.5?' on':'');pk.style.transform='scale('+(1+0.14*Math.sin(q*Math.PI))+')'};
 if(!window.__RENDER){var t0=performance.now();(function loop(now){var t=((now-t0)/1000)%(window.__DURATION+0.8);window.__seek(Math.min(t,window.__DURATION));requestAnimationFrame(loop)})(t0)}}
</script></body></html>`

fs.mkdirSync(OUT, { recursive: true })
const staticHtml = path.join(OUT, 'source-static.html')
const reelHtml = path.join(OUT, 'source-reel.html')
fs.writeFileSync(staticHtml, page('static'))
fs.writeFileSync(reelHtml, page('reel'))
const url = (f, q = '') => pathToFileURL(f).href + q

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--hide-scrollbars'] })
try {
  const p = await browser.newPage()
  // Faces load lazily, so ask for each one, then confirm it is really the brand face and not a fallback.
  const ready = async () => {
    const ok = await p.evaluate(async () => {
      const want = ['500 20px Inter', '700 20px Inter', '800 20px Inter', '900 20px Inter', "700 20px 'JetBrains Mono'"]
      const got = await Promise.all(want.map(f => document.fonts.load(f)))
      await document.fonts.ready
      return want.every((f, i) => got[i].length > 0 && document.fonts.check(f))
    })
    if (!ok) throw new Error('brand fonts did not load')
  }
  await p.setViewport({ width: 1080, height: 1350, deviceScaleFactor: 1 })
  const names = { 1: 'concept-1-licence-first', 2: 'concept-2-one-price-one-date', 3: 'concept-3-describe-it' }
  for (const c of [1, 2, 3]) {
    await p.goto(url(staticHtml, `?mode=static&c=${c}`), { waitUntil: 'networkidle0' })
    await ready()
    const file = path.join(OUT, `static-4x5-${names[c]}.png`)
    await p.screenshot({ path: file }); console.log('png', path.basename(file))
  }
  if (process.argv[2] === 'stills') {
    await p.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 })
    await p.evaluateOnNewDocument(() => { window.__RENDER = true })
    await p.goto(url(reelHtml), { waitUntil: 'networkidle0' })
    await ready()
    fs.mkdirSync(path.join(OUT, 'stills'), { recursive: true })
    for (const t of [1.6, 3.0, 4.4, 6.2, 8.0, 10.2, 13.8, 16.8]) {
      await p.evaluate(tt => window.__seek(tt), t)
      const file = path.join(OUT, 'stills', `reel-t${String(t).replace('.', '_')}.png`)
      await p.screenshot({ path: file }); console.log('still', path.basename(file))
    }
  }
} finally { await browser.close() }

if (process.argv[2] !== 'stills') {
  const mp4 = path.join(OUT, 'reel-9x16-free-founder-call.mp4')
  execFileSync('node', [path.join(HERE, 'reel-video.mjs'), reelHtml, mp4, '30'], { stdio: 'inherit', env: { ...process.env, REEL_W: '1080', REEL_H: '1920' } })
  console.log('mp4', path.basename(mp4))
}
