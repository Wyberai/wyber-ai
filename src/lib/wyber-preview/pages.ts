// Jumping around a previewed app (the editor's page / screen picker).
//
// Generated apps move between pages by clicking their own menus, very often with no address change at all, so the picker
// reads the app's menus and clicks the chosen entry. Plain ES5 kept as source: it rides inside the preview bridge
// (web) and the phone preview's page (mobile). It does nothing until the editor posts:
//   parent → iframe: { type: 'wyber-list-pages' } / { type: 'wyber-goto', label }
//   iframe → parent: { type: 'wyber-pages', pages: [{ label, current }] }
export const WYBER_PAGES_SRC = `(function(){
if(window.parent===window)return;
var SEL='nav a,nav button,aside a,aside button,[role="navigation"] a,[role="navigation"] button,header a[href^="#"],[role="tab"]';
var SKIP=/delete|remove|log ?out|sign ?out|reset|clear|theme|dark mode|light mode|^\\+|^search\\b|^(add|new|create)\\b/i;
function targets(){var out=[],seen={},nodes=document.querySelectorAll(SEL);for(var i=0;i<nodes.length&&out.length<40;i++){var n=nodes[i];
if(!n.getClientRects().length||n.disabled)continue;
var href=n.getAttribute('href')||'';if(/^(https?:|mailto:|tel:|\\/\\/)/i.test(href)||n.getAttribute('target')==='_blank')continue;
var lines=String(n.innerText||n.getAttribute('aria-label')||'').split('\\n'),label='';for(var j=0;j<lines.length;j++){var s=lines[j].replace(/\\s+/g,' ').trim();if(/[A-Za-z\\u00C0-\\uFFFF]{2}/.test(s)){label=s.slice(0,30);break}}
if(!label||seen['_'+label]||SKIP.test(label))continue;seen['_'+label]=1;
out.push({el:n,label:label,current:n.getAttribute('aria-current')==='page'||n.getAttribute('aria-selected')==='true'})}return out}
window.addEventListener('message',function(e){var d=e.data;if(!d||typeof d!=='object')return;try{
if(d.type==='wyber-list-pages'){window.parent.postMessage({type:'wyber-pages',pages:targets().map(function(t){return{label:t.label,current:t.current}})},'*')}
else if(d.type==='wyber-goto'){var all=targets();for(var i=0;i<all.length;i++){if(all[i].label===d.label){window.__wyberGoing=true;try{all[i].el.click()}finally{window.__wyberGoing=false}break}}}
}catch(err){}});
})()`
