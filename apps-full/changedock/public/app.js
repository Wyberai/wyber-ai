import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const KINDS = [['new', 'New'], ['improved', 'Improved'], ['fixed', 'Fixed'], ['breaking', 'Breaking']]
const changes = (list) => h('ul', { class: 'changes' }, list.map((e) => h('li', {}, h('span', { class: 'kind ' + e.kind }, e.kind), e.body)))

function write(state, r) {
  const rows = h('div', { class: 'stack' })
  const add = (e = {}) => { const row = h('div', { class: 'row' }, select('kind', KINDS, e.kind ?? 'improved'), h('input', { class: 'what', value: e.body ?? '', placeholder: 'What changed, in plain words', 'aria-label': 'Change', required: true }), h('button', { type: 'button', class: 'ghost', 'aria-label': 'Remove', onclick: () => row.remove() }, '×')); rows.append(row) }
  if (r) r.entries.forEach(add); else add()
  const d = dialog(r ? `Edit ${r.version}` : 'New release', form([field('Title', input('title', { required: true, value: r?.title })), field('Version (leave empty to choose from the changes)', input('version', { value: r?.version, placeholder: 'automatic' })), rows, h('button', { type: 'button', onclick: () => add() }, 'Add change')], 'Save', async (v) => {
    await api('/releases' + (r ? '/' + r.id : ''), r ? 'PATCH' : 'POST', { title: v.title, version: v.version, entries: [...rows.children].map((x) => ({ kind: x.querySelector('select').value, body: x.querySelector('.what').value })) })
    d.close(); await state.show()
  }))
}

const screens = {
  releases: { label: 'Releases', async render(state) {
    const rows = await api('/releases')
    const boss = state.me.role === 'owner'
    const later = (r) => { const d = dialog('Publish ' + r.version + ' later', form([field('When', input('at', { type: 'datetime-local', required: true }))], 'Schedule', async (v) => { await api(`/releases/${r.id}/publish`, 'POST', { at: new Date(v.at).toISOString() }); d.close(); await state.show() })) }
    return [head('Releases', h('a', { href: '/?changelog', target: '_blank' }, 'Public changelog'), h('button', { class: 'primary', onclick: () => write(state) }, 'New release')),
      h('div', { class: 'line-of' }, rows.map((r) => h('article', { class: 'card stack ' + r.status }, h('div', { class: 'row between' }, h('b', { class: 'ver' }, r.version), badge(r.status === 'scheduled' ? 'goes out ' + when(r.publish_at) : r.status, r.status === 'published' ? 'good' : 'warn')), h('h2', {}, r.title), changes(r.entries),
        h('div', { class: 'row' }, (boss || r.status !== 'published') && h('button', { onclick: () => write(state, r) }, 'Edit'), boss && r.status !== 'published' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/releases/${r.id}/publish`, 'POST', {}); toast('Published'); await state.show() }) }, 'Publish now'), boss && r.status !== 'published' && h('button', { onclick: () => later(r) }, 'Schedule'), r.status === 'published' && h('span', { class: 'muted' }, `${r.moods.love ?? 0} loved · ${r.moods.ok ?? 0} fine · ${r.moods.confused ?? 0} confused`))))),
      !rows.length && h('p', { class: 'muted' }, 'Write your first release.')]
  } },
  readers: { label: 'Subscribers', owner: true, async render() {
    const rows = await api('/subscribers')
    return [head('Subscribers'), table(['Email', 'Confirmed', 'Since'], rows.map((s) => tr([s.email, s.confirmed ? 'yes' : 'not yet', when(s.created)])), 'No one yet. They sign up on the public page.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Product'), form([field('Name', input('product', { value: state.data.product, required: true })), field('Line under the name', input('tagline', { value: state.data.tagline }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function changelog() {
  const c = await api('/public/changelog')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, c.product + ' changelog'), h('p', { class: 'muted' }, c.tagline),
    h('div', { class: 'card' }, form([field('Get new releases by email', input('email', { type: 'email', required: true }))], 'Subscribe', async (v) => { await api('/public/subscribe', 'POST', v); toast('Check your email to confirm') })),
    h('div', { class: 'line-of' }, c.releases.map((r) => { const counts = h('span', { class: 'muted' }); return h('article', { class: 'card stack' }, h('div', { class: 'row between' }, h('b', { class: 'ver' }, r.version), h('span', { class: 'muted' }, r.date)), h('h2', {}, r.title), changes(r.entries), h('div', { class: 'row' }, [['love', 'Love it'], ['ok', 'Fine'], ['confused', 'Confused']].map(([mood, label]) => h('button', { onclick: guard(async () => { await api('/public/react/' + r.id, 'POST', { mood }); counts.textContent = 'Thanks' }) }, label)), counts)) })), !c.releases.length && h('p', {}, 'Nothing released yet.')))
}
async function link(kind, token) {
  await api(`/public/${kind}/${token}`, 'POST', {})
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, kind === 'confirm' ? 'You are subscribed' : 'You will not get any more emails'), h('a', { href: '/?changelog' }, 'Read the changelog')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Changedock', screens, load: async () => { const s = await api('/settings'); return { title: s.product, ...s } } })
guard(() => (q.has('confirm') ? link('confirm', q.get('confirm')) : q.has('unsubscribe') ? link('unsubscribe', q.get('unsubscribe')) : q.has('changelog') ? changelog() : show()))()
