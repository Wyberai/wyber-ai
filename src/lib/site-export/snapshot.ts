// The page as it looks once it has run, taken in the person's own browser, in a sandboxed frame that cannot reach the
// editor or their session. It is never run on our server.

export interface Snapshot { body: string; css: string; lang: string; fonts: string[]; /** Pages that did not fit in the copy. */ missed?: number }

// Our sites send people on with one small helper. For the copy, it is asked where each button leads instead of going.
const GO = 'const go = (href: string) => { if (href) window.location.href = href }'
const ASKED = 'const go = (href: string) => { if ((window as any).__wyberAsk) { (window as any).__wyberLast = href; return } if (href) window.location.href = href }'

export function readyForCapture<T extends Record<string, unknown>>(files: T): T {
  return Object.fromEntries(Object.entries(files).map(([path, v]) => {
    const text = typeof v === 'string' ? v : (v as { content?: string })?.content ?? ''
    if (!text.includes(GO)) return [path, v]
    const changed = text.replace(GO, () => ASKED)
    return [path, typeof v === 'string' ? changed : { ...(v as object), content: changed }]
  })) as T
}

const CAPTURE = (token: string) => `<script>
(function () {
  var MOST_PAGES = 100, MOST_LETTERS = 1300000
  function wait(ms) { return new Promise(function (done) { setTimeout(done, ms) }) }
  // The page as it stands, tidied on a copy so the running page is not disturbed.
  function copy() {
    window.__wyberAsk = true
    document.querySelectorAll('#root button').forEach(function (button) {
      if (button.closest('form') || button.hasAttribute('aria-expanded') || button.hasAttribute('aria-pressed')) return
      button.removeAttribute('data-go')
      window.__wyberLast = ''
      button.click()
      if (window.__wyberLast) button.setAttribute('data-go', window.__wyberLast)
    })
    window.__wyberAsk = false
    var root = document.getElementById('root')
    if (!root) return null
    var page = root.cloneNode(true)
    // A language switch cannot work in a copy, so it is left out rather than sitting there doing nothing.
    page.querySelectorAll('button[aria-pressed]').forEach(function (button) {
      var group = button.parentElement
      if (button.textContent.trim() === 'EN' && group) group.remove()
    })
    // Anything still waiting to fade in is shown, since the copy has nothing to fade it in.
    page.querySelectorAll('[style]').forEach(function (el) {
      if (el.style.opacity !== '' && Number(el.style.opacity) < 1) { el.style.opacity = ''; el.style.transform = '' }
    })
    return page
  }
  // Other pages of the same site are addresses like #/about. A plain #menu is a place on the page, not a page.
  function addPages(list, seen) {
    document.querySelectorAll('#root a[href^="#/"]').forEach(function (link) {
      var path = link.getAttribute('href').slice(2)
      try { path = decodeURIComponent(path) } catch (e) {}
      if (path && !seen[path]) { seen[path] = true; list.push(path) }
    })
  }
  // One copy of a page's own part; the router in the exported site shows one at a time.
  function section(path, from) {
    var box = document.createElement('div')
    box.setAttribute('data-page', path)
    box.style.display = path ? 'none' : 'contents'
    while (from.firstChild) box.appendChild(from.firstChild)
    return box
  }
  async function send() {
    var home = copy()
    var missed = 0
    if (home) {
      var list = [], seen = {}, others = [], size = home.innerHTML.length
      var main = home.querySelector('main')
      addPages(list, seen)
      for (var i = 0; i < list.length; i++) {
        if (i >= MOST_PAGES) { missed = list.length - i; break }
        window.location.hash = '#/' + encodeURIComponent(list[i]).replace(/%2F/gi, '/')
        await wait(120)
        var page = copy()
        if (!page) continue
        addPages(list, seen)
        var part = main ? page.querySelector('main') || page : page
        size += part.innerHTML.length
        if (size > MOST_LETTERS) { missed = list.length - i; break }
        others.push(section(list[i], part))
      }
      if (others.length) {
        // The header and footer are kept once, around whichever page is showing.
        var holder = main || home
        holder.appendChild(section('', holder))
        others.forEach(function (box) { holder.appendChild(box) })
      }
    }
    var css = Array.prototype.map.call(document.querySelectorAll('style'), function (s) { return s.textContent }).join('\\n')
    var fonts = Array.prototype.map.call(document.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.href })
    var chat = document.getElementById('wyber-whatsapp')
    parent.postMessage({ wyberSnapshot: ${JSON.stringify(token)}, body: home ? home.innerHTML + (chat ? chat.outerHTML : '') : '', css: css, lang: document.documentElement.lang || 'en', fonts: fonts, missed: missed }, '*')
  }
  window.addEventListener('load', function () { setTimeout(send, 3500) })
})()
</script>`

export function captureSnapshot(html: string): Promise<Snapshot> {
  const token = Math.random().toString(36).slice(2)
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;height:6000px;border:0'
  return new Promise((resolve, reject) => {
    const done = () => { window.removeEventListener('message', listen); clearTimeout(timer); frame.remove() }
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || e.data?.wyberSnapshot !== token) return
      done()
      if (!e.data.body) reject(new Error('The page came out empty. Check that the preview works, then try again.'))
      else resolve({ body: String(e.data.body), css: String(e.data.css), lang: String(e.data.lang), fonts: (e.data.fonts as unknown[]).map(String), missed: Number(e.data.missed) || 0 })
    }
    const timer = setTimeout(() => { done(); reject(new Error('The page took too long to draw. Try again.')) }, 60_000)
    window.addEventListener('message', listen)
    frame.srcdoc = html.includes('</body>') ? html.replace('</body>', () => `${CAPTURE(token)}</body>`) : html + CAPTURE(token)
    document.body.appendChild(frame)
  })
}
