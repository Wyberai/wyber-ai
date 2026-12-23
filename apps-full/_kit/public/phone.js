// The frame for the phone apps: title bar, bottom tabs, install, and a queue
// that holds changes made without a connection and sends them when it returns.
import { h, api, toast, swap } from '/kit.js'
import { guard, adminCards, passwordDialog, signIn } from '/ui.js'

const KEY = 'queued-changes'
const queued = () => JSON.parse(localStorage.getItem(KEY) || '[]')
const keep = (list) => localStorage.setItem(KEY, JSON.stringify(list))

// Like api(), for changes: without a connection they wait on the phone.
export async function send(path, method = 'POST', body = {}) {
  try { return await api(path, method, body) } catch (e) {
    if (!(e instanceof TypeError)) throw e
    keep([...queued(), { path, method, body }])
    toast('No connection. Saved on this phone and sent later.')
    return { queued: true }
  }
}
let flushing = false
export async function flush() {
  if (flushing) return 0
  flushing = true
  let sent = 0
  try {
    while (queued().length) {
      const [next] = queued()
      // A refusal is final and dropped; a lost connection stops the run.
      try { await api(next.path, next.method, next.body); sent++ } catch (e) { if (e instanceof TypeError) break; toast(e.message, true) }
      keep(queued().slice(1))
    }
  } finally { flushing = false }
  return sent
}

export const sheet = (title, ...content) => h('section', { class: 'card stack' }, title && h('h2', {}, title), content)
export const ring = (done, total, label) => h('div', { class: 'ring', style: `--p:${total ? Math.min(100, Math.round((done / total) * 100)) : 0}`, role: 'img', 'aria-label': `${done} of ${total} ${label}` }, h('div', {}, h('strong', {}, `${done}/${total}`), h('span', {}, label)))
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

async function meTab(state) {
  const signOut = guard(async () => { await api('/logout', 'POST', {}); await caches?.delete('data-v1'); keep([]); await state.show() })
  return [
    sheet(state.me.name, h('p', { class: 'muted' }, 'Add this app to your home screen from the browser menu to open it like any other app. It keeps working without a connection.'), state.install && h('button', { class: 'primary', onclick: state.install }, 'Install'), h('div', { class: 'row' }, h('button', { onclick: passwordDialog }, 'Password'), h('button', { onclick: signOut }, 'Sign out'))),
    state.me.role === 'owner' ? await adminCards(state.show) : [],
  ]
}

export function phone({ root, appName, tabs, load = async () => ({}) }) {
  const all = { ...tabs, me: { label: 'Me', icon: '⚙', render: meTab } }
  const state = { view: Object.keys(all)[0], me: null, data: null, install: null }
  async function show() {
    const who = await api('/me')
    if (!who.user) return signIn(root, appName, who.needsOwner, show)
    state.me = who.user
    state.data = await load(state)
    const content = await all[state.view].render(state)
    const nav = h('nav', { class: 'tabs' }, Object.entries(all).map(([k, t]) => h('button', { class: state.view === k ? 'on' : '', onclick: guard(async () => { state.view = k; await show() }) }, t.label, h('i', { 'aria-hidden': 'true' }, t.icon))))
    swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, appName), !navigator.onLine && h('span', { class: 'badge warn' }, 'offline')), h('main', {}, content), nav))
  }
  state.show = show
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.install = () => e.prompt() })
  addEventListener('online', guard(async () => { if (await flush()) toast('Saved changes sent'); await show() }))
  navigator.serviceWorker?.register('/sw.js').catch(() => {})
  return { state, show: async () => { await flush(); await show() } }
}
