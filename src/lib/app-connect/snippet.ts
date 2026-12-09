// Added to a published app only when its owner has switched a destination on. It watches forms being submitted and
// passes on what was typed. Sign-in and card forms are left alone entirely.

export const FORMS_MARKER = '<!--wyber-forms-->'

export function formsSnippet(projectId: string, endpoint = 'https://wyberai.com/api/app-forms'): string {
  const js = (v: string) => JSON.stringify(v).replace(/</g, '\\u003c')
  return `${FORMS_MARKER}<script>
(function () {
  var last = ''
  document.addEventListener('submit', function (e) {
    try {
      var form = e.target
      if (!form || !form.elements) return
      if (form.querySelector('input[type=password], [autocomplete^="cc-"]')) return
      var fields = {}, trap = ''
      Array.prototype.forEach.call(form.elements, function (el) {
        var type = (el.type || '').toLowerCase()
        if (type === 'submit' || type === 'button' || type === 'reset' || type === 'file' || type === 'hidden') return
        if ((type === 'checkbox' || type === 'radio') && !el.checked) return
        if (el.name === 'company_website') { trap = el.value; return }
        var label = el.labels && el.labels[0] ? el.labels[0].textContent : ''
        var key = String(el.name || el.getAttribute('aria-label') || label || el.placeholder || el.id || type).trim().slice(0, 40)
        if (key && el.value) fields[key] = String(el.value).slice(0, 500)
      })
      var body = JSON.stringify({ projectId: ${js(projectId)}, fields: fields, trap: trap })
      if (!Object.keys(fields).length || body === last) return
      last = body
      setTimeout(function () { last = '' }, 5000)
      var before = form.innerText
      fetch(${js(endpoint)}, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: body }).then(function (r) {
        if (!r.ok) return
        // Many generated forms show nothing after sending. If the app showed no sign of its own, say it was sent and clear the form.
        setTimeout(function () {
          try {
            if (!document.body.contains(form) || form.innerText !== before) return
            if (document.getElementById('wyber-sent')) return
            form.reset()
            var note = document.createElement('div')
            note.id = 'wyber-sent'
            note.setAttribute('role', 'status')
            note.textContent = '\u2713 Sent'
            note.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#111;color:#fff;padding:10px 18px;border-radius:999px;font:600 14px system-ui,sans-serif;z-index:2147483000;box-shadow:0 4px 16px rgba(0,0,0,.3)'
            document.body.appendChild(note)
            setTimeout(function () { note.remove() }, 4000)
          } catch (err) { /* never disturb the app */ }
        }, 800)
      }).catch(function () {})
    } catch (err) { /* the app's own form must never be disturbed */ }
  }, true)
})()
</script>`
}

export function injectFormSender(html: string, projectId: string): string {
  if (html.includes(FORMS_MARKER)) return html
  const snippet = formsSnippet(projectId)
  return html.includes('</body>') ? html.replace('</body>', () => `${snippet}\n</body>`) : html + snippet
}
