// Screen pieces shared by the apps. Each app keeps its own layout and style.
import { h, api, toast, dialog, field, input, form, swap } from '/kit.js'

export const guard = (fn) => async (...args) => { try { await fn(...args) } catch (e) { toast(e.message, true) } }
export const head = (title, ...actions) => h('div', { class: 'row between' }, h('h1', {}, title), h('div', { class: 'row' }, actions))
export const table = (heads, rows, empty) => rows.length
  ? h('div', { class: 'card scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows)))
  : h('p', { class: 'card muted' }, empty)
export const tr = (cells, onclick) => h('tr', onclick ? { onclick, tabindex: 0, style: 'cursor:pointer', onkeydown: (e) => e.key === 'Enter' && onclick() } : {}, cells.map((c) => h('td', {}, c)))
export const badge = (text, tone = '') => h('span', { class: 'badge ' + tone }, String(text).replaceAll('_', ' '))
export const stat = (label, value) => h('div', { class: 'card' }, h('span', { class: 'muted' }, label), h('strong', {}, value))
export const bars = (title, list, show = (v) => v) => {
  const best = Math.max(1, ...list.map((x) => x.value))
  return h('div', { class: 'card stack' }, h('h2', {}, title), list.length ? list.map((x) => h('div', {}, h('div', { class: 'row between' }, h('span', {}, x.name), h('span', { class: 'muted' }, show(x.value))), h('div', { class: 'bar' }, h('i', { style: `--w:${(x.value / best) * 100}%` })))) : h('p', { class: 'muted' }, 'Nothing here yet.'))
}
export const money = (cents, currency = 'USD') => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100)
export const toCents = (v) => Math.round(Number(v || 0) * 100)
export const when = (ms) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Cells starting with = + - @ are quoted so a spreadsheet will not run them.
export function downloadCsv(name, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replaceAll('"', '""')}"`
  const blob = new Blob([rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })
  h('a', { href: URL.createObjectURL(blob), download: name }).click()
}

export function passwordDialog() {
  const d = dialog('Change password', form([
    field('Current password', input('current', { type: 'password', required: true })),
    field('New password', input('next', { type: 'password', required: true, minlength: 8 })),
  ], 'Change it', async (v) => { await api('/password', 'POST', v); d.close(); toast('Password changed') }))
}

export function signIn(root, appName, needsOwner, done) {
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, needsOwner ? 'Create the owner account' : `Sign in to ${appName}`),
    form([
      needsOwner && field('Your name', input('name', { required: true })),
      field('Email', input('email', { type: 'email', required: true, autocomplete: 'username' })),
      field('Password', input('password', { type: 'password', required: true, minlength: 8 })),
    ], needsOwner ? 'Create account' : 'Sign in', async (v) => { await api(needsOwner ? '/setup' : '/login', 'POST', v); await done() })))
}

// People, API keys, webhooks and recorded messages: the owner's admin cards.
export async function adminCards(refresh) {
  const [people, keys, hooks, sent] = await Promise.all([api('/people'), api('/keys'), api('/webhooks'), api('/outbox')])
  const remove = (path, ask) => h('button', { class: 'ghost', onclick: guard(async () => { if (ask && !confirm(ask)) return; await api(path, 'DELETE'); await refresh() }) }, 'Remove')
  const reveal = (title, value) => dialog(title, h('div', { class: 'stack' }, h('input', { value, readonly: true, onfocus: (e) => e.target.select() }), h('p', { class: 'muted' }, 'Copy it now.')))
  const list = (rows, label, path, ask) => rows.map((r) => h('div', { class: 'row between' }, label(r), remove(path + r.id, ask)))
  return [
    h('div', { class: 'card stack' }, h('h2', {}, 'People'), people.map((p) => h('div', { class: 'row between' }, `${p.name} · ${p.role}`, p.role !== 'owner' && remove('/people/' + p.id, `Remove ${p.name}?`))),
      form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('First password', input('password', { type: 'password', required: true, minlength: 8 }))], 'Add a person', async (v) => { await api('/people', 'POST', v); await refresh() })),
    h('div', { class: 'card stack' }, h('h2', {}, 'API keys and MCP'), h('p', { class: 'muted' }, `Bearer keys work on ${location.origin}/api and ${location.origin}/mcp`),
      list(keys, (k) => k.label, '/keys/'),
      form([field('New key label', input('label', { required: true }))], 'Create key', async (v) => { const r = await api('/keys', 'POST', v); await refresh(); reveal('Your new key', r.key) })),
    h('div', { class: 'card stack' }, h('h2', {}, 'Webhooks'), list(hooks, (k) => k.url, '/webhooks/'),
      form([field('Address', input('url', { type: 'url', required: true }))], 'Add webhook', async (v) => { const r = await api('/webhooks', 'POST', v); await refresh(); reveal('Signing secret', r.secret) })),
    h('div', { class: 'card stack' }, h('h2', {}, 'Messages'), h('p', { class: 'muted' }, 'Test mode: recorded here, not sent.'),
      sent.slice(0, 30).map((m) => h('button', { class: 'ghost', onclick: () => dialog(m.subject, h('div', { class: 'stack' }, h('p', { class: 'muted' }, m.recipient), h('p', {}, m.body))) }, `${when(m.at)} · ${m.subject}`))),
  ]
}

// The signed-in frame: asks who you are, then shows the chosen screen.
export function shell({ root, appName, nav = 'header', screens, load = async () => ({}) }) {
  const state = { view: Object.keys(screens)[0], me: null, data: null }
  async function show() {
    const who = await api('/me')
    if (!who.user) return signIn(root, appName, who.needsOwner, show)
    state.me = who.user
    state.data = await load(state)
    const allowed = Object.entries(screens).filter(([, s]) => !s.owner || state.me.role === 'owner')
    if (!allowed.some(([k]) => k === state.view)) state.view = allowed[0][0]
    const content = await screens[state.view].render(state)
    const links = allowed.map(([k, s]) => h('button', { class: state.view === k ? 'on' : 'ghost', onclick: guard(async () => { state.view = k; await show() }) }, s.label))
    const account = [h('button', { class: 'ghost', onclick: passwordDialog }, 'Password'), h('button', { class: 'ghost', onclick: guard(async () => { await api('/logout', 'POST', {}); await show() }) }, 'Sign out')]
    const brand = h('strong', { class: 'brand' }, state.data.title ?? appName)
    swap(root, h('div', { class: nav === 'side' ? 'side' : 'topped' }, h('nav', {}, brand, links, h('span', { class: 'spacer' }), account), h('main', {}, content)))
  }
  state.show = show
  return { state, show }
}
