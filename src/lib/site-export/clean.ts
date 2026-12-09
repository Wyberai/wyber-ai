// A snapshot comes from the browser, and what is made from it runs on someone's own server, so nothing in it is trusted:
// no scripts, no event handlers, no javascript: addresses and nothing PHP would run.
import type { Snapshot } from './snapshot'

const MAX = 1_500_000

export function cleanSnapshot(raw: unknown): Snapshot {
  const s = (raw ?? {}) as Partial<Snapshot>
  const body = String(s.body ?? '').slice(0, MAX)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|iframe|object|embed|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|iframe|object|embed|base|meta)\b[^>]*>/gi, '')
    // Attributes are removed tag by tag, so words on the page are never touched.
    .replace(/<[a-z][^>]*>/gi, tag => tag
      .replace(/\s(on[a-z]+|data-wyber-[\w-]+|srcdoc|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\sdata-go\s*=\s*"(?!https?:\/\/|mailto:|tel:|#)[^"]*"/gi, '')
      .replace(/\s(href|src|action|xlink:href)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, ''))
    .replace(/<\?/g, '&lt;?')
  const css = String(s.css ?? '').slice(0, MAX).replace(/<\/?style[^>]*>/gi, '').replace(/<\?/g, '').replace(/\*\/\s*Theme Name:/gi, '')
  const fonts = (Array.isArray(s.fonts) ? s.fonts : []).map(String).filter(u => /^https:\/\/(fonts\.googleapis\.com|api\.fontshare\.com)\/[^"'<>\s]*$/.test(u)).slice(0, 6)
  const lang = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(String(s.lang)) ? String(s.lang) : 'en'
  return { body, css, lang, fonts }
}

export interface Owner { whatsapp: string; email: string }

/** The contact details the site's enquiry form sends to, from the project's own details file. */
export function ownerOf(files: Record<string, { content?: string } | string>): Owner {
  const all = Object.values(files).map(v => (typeof v === 'string' ? v : v?.content ?? '')).join('\n')
  const read = (key: string) => all.match(new RegExp(`export const OWNER = \\{[\\s\\S]*?\\b${key}:\\s*"([^"]*)"`))?.[1] ?? ''
  return { whatsapp: read('whatsapp').replace(/\D/g, ''), email: read('email') }
}

/** The little the copied page still has to do: send the enquiry form, and open and close its questions. */
export function siteScript(owner: Owner): string {
  return `// The parts of your page that move or send something.
(function () {
  var OWNER = ${JSON.stringify(owner).replace(/</g, '\\u003c')}
  document.addEventListener('submit', function (e) {
    var form = e.target
    e.preventDefault()
    var words = []
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name && el.value && el.name !== 'company_website') words.push(el.name + ': ' + el.value)
    })
    var text = encodeURIComponent(words.join('\\n'))
    if (OWNER.whatsapp) window.location.href = 'https://wa.me/' + OWNER.whatsapp + '?text=' + text
    else if (OWNER.email) window.location.href = 'mailto:' + OWNER.email + '?body=' + text
  })
  // A site with several pages carries them all; the address says which one to show.
  function showPage() {
    var pages = document.querySelectorAll('[data-page]')
    var hash = window.location.hash
    if (!pages.length || (hash && hash.indexOf('#/') !== 0)) return
    var want = hash.slice(2)
    try { want = decodeURIComponent(want) } catch (e) {}
    var known = Array.prototype.some.call(pages, function (p) { return p.getAttribute('data-page') === want })
    Array.prototype.forEach.call(pages, function (p) {
      p.style.display = p.getAttribute('data-page') === (known ? want : '') ? 'contents' : 'none'
    })
  }
  window.addEventListener('hashchange', function () { showPage(); if (window.location.hash.indexOf('#/') === 0) window.scrollTo(0, 0) })
  setTimeout(showPage, 0)
  document.addEventListener('click', function (e) {
    var go = e.target.closest && e.target.closest('[data-go]')
    if (go) { window.location.href = go.getAttribute('data-go').replace(/&amp;/g, '&'); return }
    var button = e.target.closest && e.target.closest('[aria-expanded]')
    if (!button) return
    var open = button.getAttribute('aria-expanded') === 'true'
    var id = button.getAttribute('aria-controls')
    var panel = (id && document.getElementById(id)) || button.nextElementSibling
    if (!panel) return
    button.setAttribute('aria-expanded', String(!open))
    if (open) {
      panel.style.display = panel.getAttribute('data-shown') ? '' : 'none'
      panel.removeAttribute('data-shown')
      return
    }
    panel.style.display = ''
    if (window.getComputedStyle(panel).display === 'none') { panel.style.display = 'flex'; panel.setAttribute('data-shown', '1') }
  })
})()
`
}
