// The page as it looks once it has run, taken in the person's own browser, in a sandboxed frame that cannot reach the
// editor or their session. It is never run on our server.

export interface Snapshot { body: string; css: string; lang: string; fonts: string[] }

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
  function send() {
    window.__wyberAsk = true
    document.querySelectorAll('#root button').forEach(function (button) {
      if (button.closest('form') || button.hasAttribute('aria-expanded') || button.hasAttribute('aria-pressed')) return
      window.__wyberLast = ''
      button.click()
      if (window.__wyberLast) button.setAttribute('data-go', window.__wyberLast)
    })
    window.__wyberAsk = false
    // A language switch cannot work in a copy, so it is left out rather than sitting there doing nothing.
    document.querySelectorAll('#root button[aria-pressed]').forEach(function (button) {
      var group = button.parentElement
      if (button.textContent.trim() === 'EN' && group) group.remove()
    })
    // Anything still waiting to fade in is shown, since the copy has nothing to fade it in.
    document.querySelectorAll('#root [style]').forEach(function (el) {
      if (el.style.opacity !== '' && Number(el.style.opacity) < 1) { el.style.opacity = ''; el.style.transform = '' }
    })
    var css = Array.prototype.map.call(document.querySelectorAll('style'), function (s) { return s.textContent }).join('\\n')
    var fonts = Array.prototype.map.call(document.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.href })
    var root = document.getElementById('root')
    var chat = document.getElementById('wyber-whatsapp')
    parent.postMessage({ wyberSnapshot: ${JSON.stringify(token)}, body: root ? root.innerHTML + (chat ? chat.outerHTML : '') : '', css: css, lang: document.documentElement.lang || 'en', fonts: fonts }, '*')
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
      else resolve({ body: String(e.data.body), css: String(e.data.css), lang: String(e.data.lang), fonts: (e.data.fonts as unknown[]).map(String) })
    }
    const timer = setTimeout(() => { done(); reject(new Error('The page took too long to draw. Try again.')) }, 30_000)
    window.addEventListener('message', listen)
    frame.srcdoc = html.includes('</body>') ? html.replace('</body>', () => `${CAPTURE(token)}</body>`) : html + CAPTURE(token)
    document.body.appendChild(frame)
  })
}
