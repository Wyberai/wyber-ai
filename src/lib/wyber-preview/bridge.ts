// Preview selection bridge — Session C owns this file.
//
// The live preview iframe is served from the REMOTE builder's origin
// (preview-builder.wyberai.com), so the editor cannot reach into it. Anything
// that must run inside the preview rides along in the files we POST to the
// builder, exactly like sanitize-files' error relay: an inline, non-module
// <script> in index.html that vite's build leaves untouched.
//
// Two transient transforms (never persisted to the project):
//   1. injectWyberLoc(files)     — tags JSX DOM elements with
//      data-wyber-loc="path:line" so a click in the preview maps back to the
//      exact source location (Visual Edits' LLM-free path).
//   2. injectPreviewBridge(files) — appends the bridge <script> to index.html.
//
// The bridge script is INERT until the editor posts it a message. Protocol
// (all via postMessage, both directions use '*' — the iframe is cross-origin):
//   parent → iframe:
//     { type: 'wyber-edit-mode', on: boolean }        toggle click-to-select
//     { type: 'wyber-apply-theme', css: string }      upsert #wyber-theme-override <style>
//     { type: 'wyber-inline-text' }                   make selected element contentEditable
//     { type: 'wyber-set-class', selector?, className } live DOM class swap (optimistic)
//     { type: 'wyber-set-text', selector?, text }       live DOM text swap (optimistic)
//     { type: 'wyber-sample-colors', id }                 reply: wyber-colors {sample}
//     { type: 'wyber-set-scheme', mode: 'light'|'dark' } preview the site in light or dark
//   iframe → parent:
//     { type: 'wyber-selected-rect', rect } / { type: 'wyber-escape' }
//     { type: 'wyber-element-selected', selector, tag, text, classes, loc }
//     { type: 'wyber-text-committed', loc, selector, oldText, newText }

import { WYBER_PAGES_SRC } from './pages'
import { RISKY } from '@/lib/dev-actions/browser-run'

type FileVal = { content?: string; language?: string } | string

const fileContent = (v: FileVal | undefined): string =>
  v == null ? '' : typeof v === 'string' ? v : (v.content ?? '')

const withContent = (v: FileVal, content: string): FileVal =>
  typeof v === 'string' ? content : { ...v, content }

// ── 1. data-wyber-loc injection ────────────────────────────────────────────

// Lowercase DOM elements only — attributes on capitalized components become
// props and never reach the DOM. Conservative whitelist keeps false positives
// (comparisons like `a < b`) from corrupting expressions.
const HTML_TAGS = new Set([
  'div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'button', 'img',
  'section', 'header', 'footer', 'nav', 'main', 'aside', 'article',
  'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th',
  'form', 'label', 'input', 'textarea', 'select', 'option',
  'strong', 'em', 'small', 'blockquote', 'pre', 'code', 'figure', 'figcaption',
  'video', 'audio', 'canvas', 'svg', 'footer', 'summary', 'details',
])

// Characters that legitimately precede a JSX opening tag. Anything else
// (identifier char, digit, quote) means "probably a comparison/generic" → skip.
const JSX_PREFIX = new Set(['(', '{', '>', ',', '?', ':', '&', '|', ';', '[', '='])

// True when `idx` sits inside an (unclosed) string literal on this line —
// counts unescaped quote chars before it. Crude but errs toward skipping.
function insideString(line: string, idx: number): boolean {
  let sq = 0, dq = 0, bt = 0
  for (let i = 0; i < idx; i++) {
    const c = line[i]
    if (c === '\\') { i++; continue }
    if (c === "'" && !dq && !bt) sq ^= 1
    else if (c === '"' && !sq && !bt) dq ^= 1
    else if (c === '`' && !sq && !dq) bt ^= 1
  }
  return !!(sq || dq || bt)
}

/**
 * Tag JSX DOM-element opening tags with data-wyber-loc="path:line".
 * Line numbers refer to the ORIGINAL file (injection never adds lines), so
 * they map 1:1 onto the user's saved source. Per-file try/catch: any hiccup
 * returns that file's original content untouched.
 */
export function injectWyberLoc<T extends Record<string, FileVal>>(files: T): T {
  const out: Record<string, FileVal> = {}
  for (const [path, val] of Object.entries(files)) {
    if (!/\.(tsx|jsx)$/.test(path)) { out[path] = val; continue }
    try {
      const src = fileContent(val)
      const lines = src.split('\n')
      let inBlockComment = false
      const tagged = lines.map((line, i) => {
        // Track /* */ blocks across lines (approximately — good enough to
        // avoid injecting into commented-out JSX).
        if (inBlockComment) {
          if (line.includes('*/')) inBlockComment = false
          return line
        }
        if (line.includes('/*') && !line.includes('*/')) inBlockComment = true

        const commentAt = line.indexOf('//')
        let result = ''
        const re = /<([a-z][a-zA-Z0-9]*)(?=[\s/>])/g
        let m: RegExpExecArray | null
        let lastEnd = 0
        re.lastIndex = 0
        while ((m = re.exec(line)) !== null) {
          const at = m.index
          const tag = m[1]
          if (!HTML_TAGS.has(tag)) continue
          if (commentAt !== -1 && at > commentAt) continue
          if (insideString(line, at)) continue
          // preceding non-whitespace char must look like a JSX position
          let p = at - 1
          while (p >= 0 && (line[p] === ' ' || line[p] === '\t')) p--
          if (p >= 0 && !JSX_PREFIX.has(line[p])) continue
          // already tagged on this line? (rebuild of an already-processed map)
          if (line.slice(at, at + 200).includes('data-wyber-loc')) continue
          result += line.slice(lastEnd, at + 1 + tag.length) + ` data-wyber-loc="${path}:${i + 1}"`
          lastEnd = at + 1 + tag.length
        }
        if (!result) return line
        return result + line.slice(lastEnd)
      })
      out[path] = withContent(val, tagged.join('\n'))
    } catch {
      out[path] = val
    }
  }
  return out as T
}

// ── 2. Bridge script ───────────────────────────────────────────────────────

// Plain ES5 non-module script: registers a message listener and nothing else
// until told to. Every handler body is try/caught — a bridge bug must never
// break a user's app.
// The element's OWN words: its text nodes plus inline children (span, strong, a, br as a space).
// Block-level children are skipped, so a picked container never reports its neighbours' sentences,
// and runs are joined with a space, never glued. Exported as source so tests can run it on a fake tree.
export const WYBER_OWN_TEXT_SRC = `function wyberOwnText(el,isInline){var s='',hasBlock=false;for(var n=el.firstChild;n;n=n.nextSibling){if(n.nodeType===3){s+=n.nodeValue}else if(n.nodeType===1){var tg=String(n.tagName).toUpperCase();if(tg==='BR'){s+=' ';continue}if(tg==='SCRIPT'||tg==='STYLE'||tg==='SVG'||tg==='NOSCRIPT')continue;if(isInline(n)){s+=wyberOwnText(n,isInline).text}else{hasBlock=true;s+=' '}}}return{text:s.replace(/\\s+/g,' ').trim(),hasBlock:hasBlock}}`

// What the preview reports about a picked element for the live page-health checks (lib/page-health.ts): the REAL computed colours, the colour
// actually behind the text (semi-transparent layers combined; a picture or gradient means it cannot be known), size, and accessible name.
// Plain ES5, exported as source so a test can run it on a fake tree.
export const WYBER_HEALTH_SRC = `function wyberRgb(s){if(!s||s==='transparent')return{r:0,g:0,b:0,a:0};var m=/^rgba?\\(([^)]+)\\)$/.exec(String(s).trim());if(!m)return null;var p=m[1].split(/[\\s,\\/]+/).filter(Boolean);var r=parseFloat(p[0]),g=parseFloat(p[1]),b=parseFloat(p[2]),a=p.length>3?parseFloat(p[3]):1;if(p.length>3&&String(p[3]).indexOf('%')>0)a=a/100;if(!isFinite(r)||!isFinite(g)||!isFinite(b))return null;if(!isFinite(a))a=1;return{r:r,g:g,b:b,a:a}}
function wyberUnder(el){try{var r=el.getBoundingClientRect();if(!(r.width>0&&r.height>0)||!document.elementsFromPoint)return false;var list=document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2),seen=false;for(var i=0;i<list.length;i++){var u=list[i];if(u===el||(el.contains&&el.contains(u))){seen=true;continue}if(!seen)continue;if(u.contains&&u.contains(el))continue;var tg=u.tagName;if(tg==='IMG'||tg==='VIDEO'||tg==='CANVAS'||tg==='PICTURE'||tg==='svg'||tg==='SVG')return true;var us=getComputedStyle(u);if(us.backgroundImage&&us.backgroundImage!=='none')return true}}catch(e){}return false}
function wyberBackdrop(el){if(wyberUnder(el))return{bg:null,image:true};var layers=[],n=el,i=0;while(n&&n.nodeType===1&&i++<40){var s;try{s=getComputedStyle(n)}catch(e){return{bg:null,image:false}}var bi=s.backgroundImage;if(bi&&bi!=='none')return{bg:null,image:true};var c=wyberRgb(s.backgroundColor);if(c===null)return{bg:null,image:false};if(c.a>0){layers.push(c);if(c.a>=0.99)break}n=n.parentElement}
var base={r:255,g:255,b:255,a:1};if(layers.length&&layers[layers.length-1].a>=0.99){base=layers.pop()}
for(var k=layers.length-1;k>=0;k--){var t=layers[k];base={r:t.r*t.a+base.r*(1-t.a),g:t.g*t.a+base.g*(1-t.a),b:t.b*t.a+base.b*(1-t.a),a:1}}
return{bg:'rgb('+Math.round(base.r)+', '+Math.round(base.g)+', '+Math.round(base.b)+')',image:false}}
function wyberHealth(el){var o={tag:'',fg:null,bg:null,bgImage:false,fontSize:null,bold:false,w:0,h:0,interactive:false,inline:false,name:'',isImg:false,hasAlt:false,inputType:null,inputName:null};try{var cs=getComputedStyle(el),tag=el.tagName.toLowerCase(),r=el.getBoundingClientRect();o.tag=tag;o.fg=cs.color;o.fontSize=parseFloat(cs.fontSize)||null;o.bold=(parseInt(cs.fontWeight,10)||400)>=700;o.w=Math.round(r.width*10)/10;o.h=Math.round(r.height*10)/10;var bd=wyberBackdrop(el);o.bg=bd.bg;o.bgImage=bd.image;var role=el.getAttribute('role')||'';o.interactive=(tag==='a'&&el.hasAttribute('href'))||tag==='button'||tag==='select'||tag==='textarea'||tag==='summary'||(tag==='input'&&el.getAttribute('type')!=='hidden')||role==='button'||role==='link'||role==='checkbox'||role==='tab';o.inline=cs.display==='inline';o.isImg=tag==='img';o.hasAlt=el.hasAttribute('alt');var nm=el.getAttribute('aria-label')||el.getAttribute('title')||'';if(!nm&&el.innerText)nm=el.innerText;if(!nm){var im=el.querySelector&&el.querySelector('img[alt]');if(im)nm=im.getAttribute('alt')||''}o.name=String(nm||'').trim().slice(0,80);if(tag==='input'||tag==='textarea'){o.inputType=(el.getAttribute('type')||'text').toLowerCase();o.inputName=(el.getAttribute('name')||el.getAttribute('id')||el.getAttribute('autocomplete')||'').slice(0,40)}}catch(e){}return o}`

// What the first-build probe may press. It runs on the person's own preview, which can be connected to their real database, so it never
// presses anything that sounds like it spends, deletes or sends (the server browser check's list), never submits a form, and never follows
// a mail, phone or outside link. Skipped buttons still count as navigation, so skipping one is not reported as "no navigation".
// Plain ES5, exported as source so a test can run it on a fake page.
export const WYBER_PROBE_TARGETS_SRC = `function probeTargets(){var no=new RegExp(${JSON.stringify(RISKY.source)},'i'),sel='nav a,nav button,aside a,aside button,[role="tablist"] [role="tab"],[role="navigation"] a,[role="navigation"] button';var run=[],skipped=0,seen={};try{var nodes=document.querySelectorAll(sel);for(var i=0;i<nodes.length;i++){var n=nodes[i];var t=(n.innerText||n.getAttribute('aria-label')||'').trim();if(!t||seen[t]||n.offsetParent===null)continue;seen[t]=1;var said=t+' '+(n.getAttribute('aria-label')||'')+' '+(n.getAttribute('title')||'');var submits=n.form&&n.type==='submit';var leaves=/^(mailto:|tel:|sms:|https?:|\\/\\/)/i.test(n.getAttribute('href')||'');if(no.test(said)||submits||leaves){skipped++;continue}run.push({el:n,label:t.slice(0,30)})}}catch(e){}return{run:run,skipped:skipped}}`

// On a narrow preview the menu is folded away, so the check found no screens to open. This finds the button that unfolds it.
export const WYBER_PROBE_MENU_SRC = `function probeMenu(){try{var nodes=document.querySelectorAll('header button,nav button');for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.offsetParent===null||(n.form&&n.type==='submit'))continue;var label=(n.getAttribute('aria-label')||n.getAttribute('title')||n.innerText||'').trim();if(n.getAttribute('aria-expanded')==='true')continue;if(/menu|navigation/i.test(label)||(!label&&n.getAttribute('aria-expanded')==='false'))return n}}catch(e){}return null}`

// Pressing through the screens must not change anything, so while the check runs only reads leave the app. Set up as the page
// loads, before the app's own script, because a database client keeps the fetch it first saw.
export const WYBER_PROBE_GUARD_SRC = `function guardWrites(busy){var reads=/^(GET|HEAD|OPTIONS)$/i,why='blocked during the screen check';try{var f=window.fetch;if(f)window.fetch=function(input,init){var m=(init&&init.method)||(input&&input.method)||'GET';if(busy()&&!reads.test(m))return Promise.reject(new TypeError(why));return f.apply(this,arguments)}}catch(e){}try{var p=window.XMLHttpRequest&&window.XMLHttpRequest.prototype;if(p){var o=p.open,s=p.send;p.open=function(m){this.__wm=m;return o.apply(this,arguments)};p.send=function(){if(busy()&&!reads.test(this.__wm||'GET'))throw new Error(why);return s.apply(this,arguments)}}}catch(e){}try{var n=window.navigator;if(n&&n.sendBeacon){var b=n.sendBeacon;n.sendBeacon=function(){return busy()?false:b.apply(n,arguments)}}}catch(e){}}`

export const WYBER_BRIDGE_SNIPPET = `/* wyber-select-bridge */(function(){
${WYBER_OWN_TEXT_SRC}
${WYBER_HEALTH_SRC}
function inl(n){try{var d=getComputedStyle(n).display;return d.indexOf('inline')===0||d==='contents'}catch(e){return true}}
if(window.parent===window)return;
${WYBER_PAGES_SRC};
// Heartbeat: a genuine infinite-loop/render-loop hang blocks this single JS
// thread just like everything else in the page, so a missed heartbeat IS the
// signal — no separate crash detection needed. setInterval callbacks queue
// but never run while the thread is busy-looping, so the parent seeing a gap
// reliably means "frozen", not "briefly slow".
function beat(){try{window.parent.postMessage({type:'wyber-heartbeat',selecting:!!selecting},'*')}catch(e){}}
beat();setInterval(beat,2000);
var selecting=false,hoverBox=null,selEl=null,editing=false;
function box(){if(hoverBox)return hoverBox;hoverBox=document.createElement('div');hoverBox.setAttribute('style','position:fixed;z-index:2147483646;pointer-events:none;border:1.5px solid #0EA5E9;background:rgba(14,165,233,0.08);border-radius:3px;display:none;transition:all 60ms linear');document.documentElement.appendChild(hoverBox);return hoverBox}
function place(el){try{var r=el.getBoundingClientRect();var b=box();b.style.display='block';b.style.left=r.left+'px';b.style.top=r.top+'px';b.style.width=r.width+'px';b.style.height=r.height+'px'}catch(e){}}
function hide(){if(hoverBox)hoverBox.style.display='none'}
function cssPath(el){try{var parts=[];var n=el;while(n&&n.nodeType===1&&parts.length<6){var s=n.tagName.toLowerCase();if(n.id){parts.unshift(s+'#'+n.id);break}var cls=(typeof n.className==='string'?n.className:'').trim().split(/\\s+/).filter(Boolean).slice(0,2);if(cls.length)s+='.'+cls.join('.');var p=n.parentElement;if(p){var sib=Array.prototype.filter.call(p.children,function(c){return c.tagName===n.tagName});if(sib.length>1)s+=':nth-of-type('+(Array.prototype.indexOf.call(sib,n)+1)+')'}parts.unshift(s);n=p}return parts.join(' > ')}catch(e){return''}}
function px(v){var n=parseFloat(v);return isFinite(n)?Math.round(n*10)/10:null}
function geom(el){try{var r=el.getBoundingClientRect();return{x:r.left,y:r.top,w:r.width,h:r.height,vw:window.innerWidth,vh:window.innerHeight}}catch(e){return null}}
function describe(el){var locEl=el.closest?el.closest('[data-wyber-loc]'):null;var loc=locEl?locEl.getAttribute('data-wyber-loc'):null;var cnt=0;try{if(loc)cnt=document.querySelectorAll('[data-wyber-loc="'+loc.replace(/"/g,'')+'"]').length}catch(e){}var ot=wyberOwnText(el,inl);var cs=null;try{cs=getComputedStyle(el)}catch(e){}return{type:'wyber-element-selected',selector:cssPath(el),tag:el.tagName?el.tagName.toLowerCase():'',text:ot.text.slice(0,300),textHasBlockChildren:ot.hasBlock,classes:typeof el.className==='string'?el.className:'',loc:loc,locIsSelf:!!(locEl&&locEl===el),locCount:cnt,locText:locEl?(locEl.innerText||'').trim().slice(0,300):null,rect:geom(el),metrics:cs?{fontSize:px(cs.fontSize),padding:px(cs.paddingTop),radius:px(cs.borderTopLeftRadius)}:null,health:wyberHealth(el)}}
function onMove(e){if(!selecting||editing)return;var el=e.target;if(!el||el===hoverBox)return;place(el)}
function onClick(e){if(!selecting||editing||window.__wyberGoing)return;try{e.preventDefault();e.stopPropagation();var el=e.target;if(!el||el===hoverBox)return;selEl=el;place(el);window.parent.postMessage(describe(el),'*')}catch(err){}}
function sendRect(){if(!selecting||!selEl)return;try{place(selEl);window.parent.postMessage({type:'wyber-selected-rect',rect:geom(selEl)},'*')}catch(e){}}
var rectT=0;function onMoveRect(){if(rectT)return;rectT=setTimeout(function(){rectT=0;sendRect()},50)}
function onKey(e){if(selecting&&!editing&&e.key==='Escape'){try{window.parent.postMessage({type:'wyber-escape'},'*')}catch(x){}}}
function setSelecting(on){selecting=!!on;if(!on){hide();stopEdit(false)}if(on){document.addEventListener('mousemove',onMove,true);document.addEventListener('click',onClick,true);document.addEventListener('keydown',onKey,true);window.addEventListener('scroll',onMoveRect,true);window.addEventListener('resize',onMoveRect)}else{document.removeEventListener('mousemove',onMove,true);document.removeEventListener('click',onClick,true);document.removeEventListener('keydown',onKey,true);window.removeEventListener('scroll',onMoveRect,true);window.removeEventListener('resize',onMoveRect)}}
var editOld='';
function commit(){if(!selEl||!editing)return;try{var nt=wyberOwnText(selEl,inl).text,dd=describe(selEl);window.parent.postMessage({type:'wyber-text-committed',loc:dd.loc,tag:dd.tag,locIsSelf:dd.locIsSelf,locCount:dd.locCount,selector:cssPath(selEl),oldText:editOld,newText:nt},'*')}catch(e){}stopEdit(true)}
function stopEdit(committed){if(!editing)return;editing=false;try{if(selEl){selEl.removeAttribute('contenteditable');selEl.removeEventListener('blur',commit);selEl.removeEventListener('keydown',onEditKey)}}catch(e){}}
function onEditKey(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();commit()}if(e.key==='Escape'){try{if(selEl)selEl.innerText=editOld}catch(err){}stopEdit(false)}}
function startEdit(){if(!selEl||editing)return;try{var o=wyberOwnText(selEl,inl);if(o.hasBlock||!o.text)return;editing=true;editOld=o.text;selEl.setAttribute('contenteditable','true');selEl.addEventListener('blur',commit);selEl.addEventListener('keydown',onEditKey);selEl.focus()}catch(e){editing=false}}
function applyTheme(css){try{var st=document.getElementById('wyber-theme-override');if(!st){st=document.createElement('style');st.id='wyber-theme-override';document.head.appendChild(st)}st.textContent=String(css||'')}catch(e){}}
/* real colours the page uses, and which design tokens actually resolve */
function sampleColors(id){try{var root=document.documentElement,rs=getComputedStyle(root),names=['foreground','muted-foreground','primary','accent-foreground','destructive','background','card','muted','secondary','accent'],tokens={},probe=document.createElement('span');probe.style.display='none';document.body.appendChild(probe);
for(var i=0;i<names.length;i++){var raw=(rs.getPropertyValue('--'+names[i])||'').trim(),val=null;if(raw){var tries=['hsl('+raw+')','oklch('+raw+')',raw];for(var j=0;j<tries.length&&!val;j++){probe.style.color='';probe.style.color=tries[j];if(probe.style.color){val=getComputedStyle(probe).color}}}tokens[names[i]]=val}
document.body.removeChild(probe);
var tc={},bc={},all=document.body.getElementsByTagName('*'),lim=Math.min(all.length,1500);
for(var k=0;k<lim;k++){var n=all[k];if(n.offsetWidth===0&&n.offsetHeight===0)continue;var c=getComputedStyle(n);var hasText=false;for(var m=n.firstChild;m;m=m.nextSibling){if(m.nodeType===3&&m.nodeValue.replace(/\\s+/g,'')){hasText=true;break}}if(hasText){tc[c.color]=(tc[c.color]||0)+1}var bg=c.backgroundColor;if(bg&&bg!=='rgba(0, 0, 0, 0)'&&bg!=='transparent'){bc[bg]=(bc[bg]||0)+n.offsetWidth*n.offsetHeight/1000+1}}
function top(o){return Object.keys(o).map(function(c){return{css:c,n:o[c]}}).sort(function(a,b){return b.n-a.n}).slice(0,12)}
window.parent.postMessage({type:'wyber-colors',id:id,sample:{tokens:tokens,text:top(tc),bg:top(bc)}},'*')}catch(e){try{window.parent.postMessage({type:'wyber-colors',id:id,sample:null},'*')}catch(x){}}}
/* light/dark preview: flip the .dark class, and any prefers-color-scheme rules on same-origin sheets */
function setScheme(mode){try{var dark=mode==='dark',root=document.documentElement;root.classList.toggle('dark',dark);root.style.colorScheme=dark?'dark':'light';var sheets=document.styleSheets;for(var i=0;i<sheets.length;i++){var rules=null;try{rules=sheets[i].cssRules}catch(e){continue}if(!rules)continue;walk(rules,dark)}}catch(e){}}
function walk(rules,dark){for(var j=0;j<rules.length;j++){var r=rules[j];if(r.type===4&&r.media){var mt=r.media.mediaText||'';if(/prefers-color-scheme:\\s*dark/.test(mt)){if(!r.__wm)r.__wm=mt;r.media.mediaText=dark?'all':'not all'}else if(/prefers-color-scheme:\\s*light/.test(mt)){if(!r.__wm)r.__wm=mt;r.media.mediaText=dark?'not all':'all'}}if(r.cssRules&&r.type!==4)walk(r.cssRules,dark)}}
/* first-build probe: read-mostly walk of the nav; only runs when asked */
var probeErrs=[],probing=false;
${WYBER_PROBE_GUARD_SRC}
guardWrites(function(){return probing});
try{window.addEventListener('error',function(ev){try{probeErrs.push(String(ev&&ev.message||'error').slice(0,300))}catch(x){}});
var ce0=console.error;console.error=function(){try{probeErrs.push(Array.prototype.slice.call(arguments).map(String).join(' ').slice(0,300))}catch(x){}return ce0.apply(console,arguments)}}catch(e){}
function probeView(label){var root=document.getElementById('root');var txt=root?(root.innerText||''):'';var ov=document.getElementById('wyber-error');var imgs=document.images,bad=0,i;for(i=0;i<imgs.length;i++){if(imgs[i].complete&&imgs[i].naturalWidth===0&&imgs[i].getAttribute('src'))bad++}var ph=txt.match(/coming soon|lorem ipsum|TODO:|placeholder text/i);return{label:label,textLength:txt.trim().length,errorOverlay:!!(ov&&ov.style.display==='block'),imgTotal:imgs.length,imgBroken:bad,deadLinks:document.querySelectorAll('a[href="#"]').length,placeholderText:ph?ph[0]:null,errors:probeErrs.splice(0,5)}}
${WYBER_PROBE_TARGETS_SRC}
${WYBER_PROBE_MENU_SRC}
function runProbe(id){if(probing)return;probing=true;var menu=probeTargets().run.length?null:probeMenu();if(!menu)return probeScreens(id);try{menu.click()}catch(e){}setTimeout(function(){probeScreens(id)},450)}
function probeScreens(id){var back=false,views=[],found=probeTargets(),targets=found.run,all=targets.length+found.skipped,run=targets.slice(0,8),k=0;function finish(){if(!run[0]||back){return done()}back=true;reach(run[0],function(el){try{el.click()}catch(e){}done()})}
function done(){probing=false;try{window.parent.postMessage({type:'wyber-probe-result',id:id,snapshot:{views:views,navFound:all,navVisited:run.length}},'*')}catch(e){}}
try{views.push(probeView('initial'))}catch(e){}
function press(t,el){try{el.click()}catch(e){}setTimeout(function(){try{views.push(probeView(t.label))}catch(e){}next()},450)}
// The menu folds away again after each press, so it is reopened and the item found afresh.
function reach(t,use){var gone=t.el.isConnected===false||t.el.offsetParent===null,menu=gone?probeMenu():null;if(!menu)return use(t.el);try{menu.click()}catch(e){}setTimeout(function(){var same=probeTargets().run.filter(function(x){return x.label===t.label})[0];use(same?same.el:t.el)},450)}
function next(){if(k>=run.length)return finish();var t=run[k++];reach(t,function(el){press(t,el)})}
next()}
window.addEventListener('message',function(e){var d=e.data;if(!d||typeof d!=='object')return;try{
if(d.type==='wyber-probe')runProbe(d.id);
else if(d.type==='wyber-edit-mode')setSelecting(!!d.on);
else if(d.type==='wyber-apply-theme')applyTheme(d.css);
else if(d.type==='wyber-sample-colors')sampleColors(d.id);
else if(d.type==='wyber-set-scheme')setScheme(d.mode);
else if(d.type==='wyber-measure')sendRect();
else if(d.type==='wyber-inline-text')startEdit();
else if(d.type==='wyber-set-class'){var el2=null;try{el2=d.selector?document.querySelector(d.selector):selEl}catch(qe){el2=selEl}if(el2){el2.className=String(d.className||'');if(d.paint&&d.paint.prop){try{el2.style[d.paint.prop]=String(d.paint.value||'')}catch(pe){}}}if(el2&&selecting&&el2===selEl){place(el2);sendRect()}}
else if(d.type==='wyber-set-text'){var el3=null;try{el3=d.selector?document.querySelector(d.selector):selEl}catch(qe2){el3=selEl}if(el3)el3.innerText=String(d.text==null?'':d.text)}
}catch(err){}});
})()`

export const WYBER_BRIDGE_SCRIPT = `<script>${WYBER_BRIDGE_SNIPPET}</script>`

/**
 * Append the bridge script to index.html (idempotent, marker-checked).
 * Runs AFTER sanitizeFiles so index.html is guaranteed to exist. Any failure
 * returns the map unchanged — select mode degrades to dead buttons, the
 * preview itself is never at risk.
 */
export function injectPreviewBridge<T extends Record<string, FileVal>>(files: T): T {
  try {
    const idx = files['index.html']
    const html = fileContent(idx)
    if (!html || html.includes('wyber-select-bridge')) return files
    const next = html.includes('</body>')
      ? html.replace('</body>', `${WYBER_BRIDGE_SCRIPT}\n</body>`)
      : html + '\n' + WYBER_BRIDGE_SCRIPT
    return { ...files, 'index.html': withContent(idx, next) }
  } catch {
    return files
  }
}
