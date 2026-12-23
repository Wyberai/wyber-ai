import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['target', 'intro', 'meeting', 'diligence', 'committed', 'passed']
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const ext = (href, label) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label)

async function open(state, id) {
  const i = await api('/investors/' + id)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const d = dialog(i.name, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${i.firm} · ${i.email}`),
    form([h('div', { class: 'row' }, field('Stage', select('stage', STAGES.map((s) => [s, s]), i.stage)), field('Amount', input('amount', { type: 'number', step: '1', value: i.amount / 100 }))), h('div', { class: 'row' }, field('Next step', input('next', { value: i.next })), field('By', input('nextOn', { type: 'date', value: i.next_on ?? later(5) })))], 'Save', async (v) => { await api(`/investors/${id}/move`, 'POST', { ...v, amount: toCents(v.amount || 0) }); toast('Saved'); await again() }),
    boss && h('div', { class: 'row' }, h('button', { onclick: guard(async () => { await api(`/investors/${id}/access`, 'POST', { on: !i.access }); await again() }) }, i.access ? 'Close data room' : 'Open data room'), !!i.access && ext('/?room=' + i.token, 'Their view')),
    form([field('What happened', input('note', { required: true }))], 'Log contact', async (v) => { await api(`/investors/${id}/touch`, 'POST', v); await again() }),
    h('ul', {}, i.touches.map((t) => h('li', {}, t.note, h('small', { class: 'muted' }, ` — ${t.who}, ${when(t.at)}`)))),
    i.seen.length > 0 && [h('h3', {}, 'Data room visits'), table(['Opened', 'When'], i.seen.map((v) => tr([v.name ?? 'the room', when(v.at)])), '')]))
}

const thermometer = (r) => h('div', { class: 'raise' }, h('div', { class: 'fill', style: `width:${Math.min(100, r.committed / r.target * 100)}%` }), h('div', { class: 'maybe', style: `left:${Math.min(100, r.committed / r.target * 100)}%;width:${Math.max(0, Math.min(100, (r.committed + r.inDiligence) / r.target * 100) - Math.min(100, r.committed / r.target * 100))}%` }), h('span', {}, `${cash(r.committed)} committed of ${cash(r.target)}`))

const screens = {
  pipeline: { label: 'Pipeline', async render(state) {
    const [rows, r] = await Promise.all([api('/investors'), api('/round')])
    const add = () => { const d = dialog('Add an investor', form([field('Name', input('name', { required: true })), field('Firm', input('firm')), field('Email', input('email', { type: 'email', required: true }))], 'Add', async (v) => { const x = await api('/investors', 'POST', v); d.close(); await state.show(); await open(state, x.id) })) }
    return [head('Pipeline', h('button', { class: 'primary', onclick: add }, 'Add investor')), thermometer(r), h('div', { class: 'stats' }, stat('In diligence', cash(r.inDiligence)), stat('Pre-money', cash(r.premoney)), stat('Dilution at target', r.dilution + '%')),
      h('div', { class: 'funnel' }, STAGES.slice(0, 5).map((s) => h('section', {}, h('h3', {}, s), rows.filter((i) => i.stage === s).map((i) => h('button', { class: 'seed', onclick: guard(() => open(state, i.id)) }, h('b', {}, i.name), h('small', {}, i.firm), i.amount > 0 && h('span', {}, cash(i.amount)), !!i.next && h('small', {}, `${i.next} · ${i.next_on.slice(5)}`), i.late && badge('late', 'bad'), i.cold && badge('gone quiet', 'warn')))))),
      rows.some((i) => i.stage === 'passed') && h('p', { class: 'muted' }, 'Passed: ', rows.filter((i) => i.stage === 'passed').map((i) => h('button', { class: 'ghost', onclick: guard(() => open(state, i.id)) }, i.name)))]
  } },
  updates: { label: 'Updates', async render(state) {
    const rows = await api('/updates')
    return [head('Investor updates'), h('div', { class: 'card' }, form([field('Title', input('title', { required: true, value: new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) + ' update' })), field('Update', h('textarea', { name: 'body', rows: 7, required: true }, 'Highlights:\n\nNumbers:\n\nWhat went wrong:\n\nNext month:\n')), field('How they can help', h('textarea', { name: 'asks', rows: 2 }))], 'Save draft', async (v) => { await api('/updates', 'POST', v); await state.show() })),
      rows.map((u) => h('article', { class: 'card stack' }, h('h2', {}, u.title), h('p', { class: 'pre' }, u.body), u.sent_at ? badge(`sent to ${u.recipients}, ${when(u.sent_at)}`, 'good') : state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { if (!confirm('Send this to everyone on the list?')) return; const r = await api(`/updates/${u.id}/send`, 'POST', {}); toast(`Queued for ${r.recipients}`); await state.show() }) }, 'Send')))]
  } },
  room: { label: 'Data room', async render(state) {
    const rows = await api('/documents')
    const boss = state.me.role === 'owner'
    return [head('Data room'), table(['Document', 'Link', 'Times opened', ''], rows.map((x) => tr([x.name, ext(x.link, 'open'), x.views, boss && h('button', { class: 'ghost', onclick: guard(async () => { await api('/documents/' + x.id, 'DELETE'); await state.show() }) }, 'Remove')])), 'No documents yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Link', input('link', { type: 'url', required: true })))], 'Add document', async (v) => { await api('/documents', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Round'), form([field('Company', input('company', { value: state.data.company, required: true })), field('Target', input('target', { type: 'number', value: state.data.target / 100 })), field('Pre-money valuation', input('premoney', { type: 'number', value: state.data.premoney / 100 })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', { ...v, target: toCents(v.target), premoney: toCents(v.premoney) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function dataRoom(token) {
  const r = await api('/public/room/' + token)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, r.company), h('p', {}, `For ${r.name}`), r.access ? [h('div', { class: 'card stack' }, h('h2', {}, 'Documents'), r.documents.map((d) => h('button', { onclick: guard(async () => { const tab = window.open('', '_blank'); const x = await api('/public/room/' + token, 'POST', { document: d.id }); tab.opener = null; tab.location = x.link }) }, d.name)), !r.documents.length && h('p', {}, 'Nothing shared yet.')), r.sent.map((u) => h('article', { class: 'card' }, h('h2', {}, u.title), h('p', { class: 'pre' }, u.body)))] : h('p', {}, 'The data room is not open for this link.'), r.updates && h('button', { class: 'ghost', onclick: guard(async () => { await api('/public/room/' + token, 'POST', { stop: true }); toast('You will get no more updates'); await dataRoom(token) }) }, 'Stop sending me updates')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Seedround', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('room') ? dataRoom(q.get('room')) : app.show()))()
