// The editor's start-up warning. It runs as a plain inline script, before and without the app's own code, because it
// exists for the case where that code never runs (proven Jul 3 2026: antivirus web filters rewrite the page and its
// scripts are never executed, with no error anywhere).
//
// A slow connection looks the same for a while, so antivirus is only mentioned once the browser says the page has
// finished loading and the editor still has not started.

export const SLOW_AFTER_MS = 12000
/** How long the editor gets to start after the browser has finished loading everything. */
export const STUCK_AFTER_LOADED_MS = 15000

export const SLOW_MESSAGE = 'The editor is taking longer than usual to load. A slow connection can cause this.'
export const STUCK_MESSAGE =
  'The editor has not started. Reload the page. If it keeps happening, antivirus software that filters web traffic (for example Kaspersky) can cause this: add wyberai.com to its exclusions, or try another browser or your phone.'

export const HYDRATION_WATCHDOG = `(function(){var start=Date.now(),loaded=0,box=null,text=null,shown='',closed=false;
var iv=setInterval(function(){
if(window.__wyber_hydrated||closed){if(box)box.remove();clearInterval(iv);return}
var now=Date.now();if(!loaded&&document.readyState==='complete')loaded=now;
if(now-start<${SLOW_AFTER_MS})return;
var next=loaded&&now-loaded>=${STUCK_AFTER_LOADED_MS}?${JSON.stringify(STUCK_MESSAGE)}:${JSON.stringify(SLOW_MESSAGE)};
if(!box){box=document.createElement('div');box.id='wyber-hydration-warning';box.setAttribute('role','status');box.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;background:#7c2d12;color:#fed7aa;font:13px/1.5 system-ui;padding:10px 44px 10px 16px;text-align:center';text=document.createElement('span');box.appendChild(text);var x=document.createElement('button');x.textContent='\\u00d7';x.setAttribute('aria-label','Close');x.style.cssText='position:absolute;right:10px;top:6px;background:none;border:none;color:#fed7aa;font-size:18px;cursor:pointer';x.onclick=function(){closed=true;box.remove()};box.appendChild(x);document.body.appendChild(box)}
if(next!==shown){shown=next;text.textContent=next}
},1000)})()`
