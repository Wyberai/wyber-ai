// Small browser helpers shared by the apps. No framework, no build step.
export const $ = (s, el = document) => el.querySelector(s)

// h('button', {class:'x', onclick}, 'Save') — text is never treated as HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'class') el.className = v
    else if (k === 'style') el.style.cssText = v
    else if (k === 'value') el.dataset.value = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  el.append(...children.flat(9).filter((c) => c != null && c !== false))
  if (props?.value != null) el.value = props.value
  return el
}

export async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'That did not work')
  return data
}

export function toast(message, bad = false) {
  const el = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, message)
  document.body.append(el)
  setTimeout(() => el.remove(), 3500)
}

export function dialog(title, content) {
  const el = h('dialog', {}, h('header', {}, h('h2', {}, title), h('button', { class: 'ghost', 'aria-label': 'Close', onclick: () => el.close() }, '✕')), content)
  el.addEventListener('close', () => el.remove())
  document.body.append(el)
  el.showModal()
  return el
}

export const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control)
export const input = (name, props = {}) => h('input', { name, ...props })
export const select = (name, options, value) => h('select', { name, value }, options.map(([v, label]) => h('option', { value: v }, label)))

// A form that reports the server's message instead of failing silently.
export function form(fields, submitLabel, onSubmit) {
  const error = h('p', { class: 'error', role: 'alert' })
  const button = h('button', { class: 'primary', type: 'submit' }, submitLabel)
  return h('form', {
    onsubmit: async (e) => {
      e.preventDefault()
      error.textContent = ''
      button.disabled = true
      try { await onSubmit(Object.fromEntries(new FormData(e.target)), e.target) }
      catch (err) { error.textContent = err.message }
      button.disabled = false
    },
  }, fields, error, button)
}

// Screen changes animate where the browser can, and never for reduced motion.
export function swap(target, node) {
  const apply = () => target.replaceChildren(node)
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()
  // A skipped animation still updates the screen; it is not an error.
  document.startViewTransition(apply).ready.catch(() => {})
}
