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
      fetch(${js(endpoint)}, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: body }).catch(function () {})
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
