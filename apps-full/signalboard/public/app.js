import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { operational: 'good', maintenance: '', degraded: 'warn', 'partial outage': 'warn', 'major outage': 'bad', investigating: 'bad', identified: 'warn', monitoring: '', resolved: 'good' }
const key = (s) => s.replace(' ', '-')

const bar = (c) => h('div', { class: 'component' }, h('div', { class: 'row' }, h('i', { class: 'lamp ' + key(c.status) }), h('b', {}, c.name), badge(c.status, tone[c.status]), h('small', {}, `${c.uptime}% up, 90 days`)), h('div', { class: 'spectrum' }, c.days.map((d) => h('i', { class: key(d.worst), title: `${d.date}: ${d.worst === 'none' ? 'not tracked' : d.worst}` }))))
const story = (i, extra) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, i.title), badge(i.state, tone[i.state]), badge(i.impact, tone[i.impact]), h('small', {}, i.names.join(', '))), i.cause && h('p', {}, h('b', {}, 'Cause: '), i.cause), h('ol', { class: 'log' }, i.updates.map((u) => h('li', {}, h('small', {}, `${when(u.at)} · ${u.state}${u.who ? ' · ' + u.who : ''}`), h('p', {}, u.body)))), extra)

const screens = {
  board: { label: 'Incidents', async render(state) {
    const d = await api('/board')
    const declare = () => { const x = dialog('New incident', form([field('Title', input('title', { required: true })), field('Impact', select('impact', d.impacts.map((i) => [i, i]), d.impacts[0])), h('fieldset', {}, h('legend', {}, 'Affected'), d.components.map((c) => h('label', {}, input('c-' + c.id, { type: 'checkbox' }), ` ${c.name} `))), field('What people are seeing', h('textarea', { name: 'body', rows: 4, required: true }))], 'Publish', async (v) => { await api('/incidents', 'POST', { title: v.title, impact: v.impact, body: v.body, components: d.components.filter((c) => v['c-' + c.id]).map((c) => c.id) }); x.close(); await state.show() })) }
    const update = (i) => h('form', { class: 'stack', onsubmit: guard(async (e) => { e.preventDefault(); const f = new FormData(e.target); await api(`/incidents/${i.id}/update`, 'POST', Object.fromEntries(f)); await state.show() }) }, h('div', { class: 'row' }, field('State', select('state', d.states.map((s) => [s, s]), i.state)), field('Impact', select('impact', d.impacts.map((s) => [s, s]), i.impact))), field('Update', h('textarea', { name: 'body', rows: 3, required: true })), field('Cause (needed to resolve)', input('cause')), h('button', { class: 'primary' }, 'Post update'))
    return [head('Incidents', h('a', { href: '/?status', target: '_blank' }, 'Public page'), h('button', { class: 'primary', onclick: declare }, 'New incident')), d.active.map((i) => story(i, [d.stale.includes(i.id) && badge('no update for over an hour', 'bad'), update(i)])), !d.active.length && h('p', { class: 'muted' }, 'Nothing open.'), d.components.map(bar), h('p', {}, `${d.subscribers} subscriber(s)`)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Service'), form([field('Name', input('service', { value: state.data.service, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a component'), form([field('Name', input('name', { required: true }))], 'Add', async (v) => { await api('/components', 'POST', v); toast('Added'); await state.show() })), await adminCards(state.show))]
  } },
}

async function statusPage() {
  const s = await api('/public/status')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.service), h('div', { class: 'banner ' + key(s.overall) }, s.overall === 'operational' ? 'All systems operational' : s.overall === 'maintenance' ? 'Maintenance in progress' : `We have a ${s.overall === 'degraded' ? 'slowdown' : s.overall}`), s.active.map((i) => story(i)), s.components.map(bar), h('div', { class: 'card' }, h('h2', {}, 'Get updates by email'), form([field('Email', input('email', { type: 'email', required: true }))], 'Subscribe', async (v) => { await api('/public/subscribe', 'POST', v); toast('Check your email to confirm') })), s.past.length > 0 && [h('h2', {}, 'Past incidents'), s.past.map((i) => story(i))]))
}
// Links only change something after a button press, so mail scanners cannot.
function confirmPage(kind, token) {
  const label = kind === 'confirm' ? 'Confirm my subscription' : 'Unsubscribe'
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, label), h('button', { class: 'primary', onclick: guard(async () => { await api(`/public/${kind}/${token}`, 'POST', {}); swap(root, h('div', { class: 'page card' }, h('p', {}, 'Done.'), h('a', { href: '/?status' }, 'Back to status'))) }) }, label)))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Signalboard', screens, load: async () => { const s = await api('/settings'); return { title: s.service, ...s } } })
guard(async () => (q.has('status') ? statusPage() : q.has('confirm') ? confirmPage('confirm', q.get('confirm')) : q.has('unsubscribe') ? confirmPage('unsubscribe', q.get('unsubscribe')) : app.show()))()
