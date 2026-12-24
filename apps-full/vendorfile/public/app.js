import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { approved: 'good', blocked: 'bad', prospect: 'warn', 'decide now': 'bad', 'will renew': 'warn', ending: 'warn', running: 'good' }
const state_ = (v) => (v.ok ? badge(v.soon.length ? v.soon.join(', ') + ' expiring' : 'papers in order', v.soon.length ? 'warn' : 'good') : badge('needs ' + v.missing.join(', '), 'bad'))

async function open(state, id) {
  const v = await api('/vendors/' + id)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const set = (status) => guard(async () => { await api('/vendors/' + id, 'PATCH', { status }); await again() })
  const d = dialog(v.name, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${v.category} · ${v.contact} · ${v.email}`), !!v.note && h('p', {}, v.note), h('div', { class: 'row' }, badge(v.status, tone[v.status]), state_(v)),
    table(['Document', 'Reference', 'Expires', 'Checked'], v.docs.map((x) => tr([x.kind, x.ref, x.expires, x.checked ? 'yes' : boss ? h('button', { onclick: guard(async () => { await api(`/docs/${x.id}/check`, 'POST', {}); await again() }) }, 'I have checked it') : 'not yet'])), 'Nothing on file.'),
    h('a', { href: '/?supplier=' + v.token, target: '_blank' }, 'Supplier’s own upload page'),
    boss && h('div', { class: 'row' }, v.status !== 'approved' && h('button', { class: 'primary', onclick: set('approved') }, 'Approve'), v.status !== 'blocked' && h('button', { onclick: set('blocked') }, 'Block'))))
}

function newComparison(state, vendors) {
  const offers = h('div', { class: 'stack' })
  const add = () => offers.append(h('div', { class: 'row offer' }, select('vendorId', vendors.map((v) => [v.id, v.name]), vendors[offers.children.length % vendors.length]?.id), h('input', { type: 'number', step: '0.01', placeholder: 'Their price', 'aria-label': 'Price', required: true })))
  add(); add()
  const d = dialog('Compare offers', form([field('What are you buying?', input('title', { required: true })), offers, h('button', { type: 'button', onclick: add }, 'Another supplier'), field('Judge on (name:weight, one per line)', h('textarea', { name: 'criteria', rows: 3, required: true }, 'Quality:30\nDelivery time:20\nSupport:10')), field('Weight of price', input('priceWeight', { type: 'number', value: 40 }))], 'Start scoring', async (v) => {
    await api('/comparisons', 'POST', { title: v.title, priceWeight: Number(v.priceWeight), criteria: v.criteria.split('\n').filter(Boolean).map((l) => { const [name, weight] = l.split(':'); return { name, weight: Number(weight) } }), offers: [...offers.children].map((r) => ({ vendorId: r.querySelector('select').value, price: toCents(r.querySelector('input').value) })) })
    d.close(); await state.show()
  }))
}

const screens = {
  vendors: { label: 'Suppliers', async render(state) {
    const rows = await api('/vendors')
    const add = () => { const d = dialog('New supplier', form([field('Name', input('name', { required: true })), field('Category', input('category', { required: true })), field('Contact', input('contact')), field('Email', input('email', { type: 'email', required: true })), field('Note', input('note'))], 'Add', async (v) => { await api('/vendors', 'POST', v); d.close(); await state.show() })) }
    return [head('Suppliers', h('button', { class: 'primary', onclick: add }, 'New supplier')), h('div', { class: 'folders' }, rows.map((v) => h('button', { class: 'folder', 'data-tab': v.category, onclick: guard(() => open(state, v.id)) }, h('b', {}, v.name), badge(v.status, tone[v.status]), state_(v)))), !rows.length && h('p', { class: 'muted' }, 'Add your first supplier.')]
  } },
  compare: { label: 'Compare', async render(state) {
    const [list, vendors] = await Promise.all([api('/comparisons'), api('/vendors')])
    return [head('Compare', vendors.length > 1 && h('button', { class: 'primary', onclick: () => newComparison(state, vendors) }, 'New comparison')), list.map((c) => h('section', { class: 'card stack' }, h('h2', {}, c.title), !!c.chosen && h('p', {}, badge('chosen: ' + c.rows.find((r) => r.vendorId === c.chosen).name, 'good'), c.reason && ' ' + c.reason),
      table(['Supplier', `Price (${c.priceWeight})`, ...c.criteria.map((x) => `${x.name} (${x.weight})`), 'Score', ''], c.rows.map((r) => tr([r.name, `${cash(r.price)} · ${r.priceMark}/5`, ...c.criteria.map((x, i) => c.chosen ? r.marks[i] ?? '—' : h('select', { 'aria-label': `${x.name} for ${r.name}`, onchange: guard(async (e) => { await api(`/comparisons/${c.id}/score`, 'POST', { vendorId: r.vendorId, criterion: i, score: Number(e.target.value) }); await state.show() }) }, h('option', { value: '' }, r.marks[i] ?? '—'), [1, 2, 3, 4, 5].map((n) => h('option', { value: n }, n)))), r.score == null ? '—' : h('b', {}, r.score), !c.chosen && state.me.role === 'owner' && r.score != null && h('button', { onclick: guard(async () => { const reason = r.score < c.rows[0].score ? prompt('This is not the top score. Why choose them?') : ''; if (reason === null) return; await api(`/comparisons/${c.id}/choose`, 'POST', { vendorId: r.vendorId, reason }); await state.show() }) }, 'Choose')])), ''))), !list.length && h('p', { class: 'muted' }, 'Add two suppliers, then compare their offers.')]
  } },
  contracts: { label: 'Contracts', async render(state) {
    const [rows, vendors] = await Promise.all([api('/contracts'), api('/vendors')])
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New contract', form([field('Supplier', select('vendorId', vendors.map((v) => [v.id, v.name]), vendors[0]?.id)), field('What for', input('title', { required: true })), field(`Yearly cost (${currency})`, input('yearly', { type: 'number', step: '0.01', required: true })), field('Term ends', input('ends', { type: 'date', required: true })), field('Notice needed (days)', input('notice', { type: 'number', value: 60 })), field('Renews by itself', select('renews', [['true', 'Yes'], ['false', 'No']], 'true'))], 'Add', async (v) => { await api('/contracts', 'POST', { ...v, yearly: toCents(v.yearly), notice: Number(v.notice) }); d.close(); await state.show() })) }
    return [head('Contracts', boss && vendors.length > 0 && h('button', { class: 'primary', onclick: add }, 'New contract')), table(['Contract', 'Supplier', 'A year', 'Give notice by', 'Term ends', 'State', ''], rows.map((c) => tr([c.title, c.vendor, cash(c.yearly), c.noticeBy, c.ends, badge(c.state, tone[c.state]), boss && !c.cancelled && h('button', { onclick: guard(async () => { if (!confirm('Record that notice has been given?')) return; await api(`/contracts/${c.id}/cancel`, 'POST', {}); await state.show() }) }, 'Notice given')])), 'No contracts yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function portal(token) {
  const v = await api('/public/vendor/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, v.company), h('h1', {}, v.name), v.ok ? badge('your documents are in order', 'good') : badge('we still need: ' + v.missing.join(', '), 'bad'),
    table(['Document', 'Reference', 'Expires', 'Checked'], v.docs.map((d) => tr([d.kind, d.ref, d.expires, d.checked ? 'yes' : 'waiting'])), 'Nothing on file yet.'),
    h('div', { class: 'card' }, form([field('Document', select('kind', [...v.required, 'Other'].map((k) => [k, k]), v.missing[0] ?? v.required[0])), field('Reference number or link', input('ref', { required: true })), field('Valid until', input('expires', { type: 'date', required: true }))], 'Send', async (x) => { await api('/public/vendor/' + token, 'POST', x); toast('Received'); await portal(token) }))))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Vendorfile', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('supplier') ? portal(q.get('supplier')) : show()))()
