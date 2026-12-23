import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { sent: 'warn', viewed: 'warn', accepted: 'good', declined: 'bad', expired: 'bad' }

async function editor(state, q) {
  const items = await api('/items')
  const rows = h('div', { class: 'stack' }), sum = h('b', { class: 'sum' })
  const cell = (cls, props) => h('input', { class: cls, ...props, oninput: () => add.total() })
  const add = (l = {}) => {
    const row = h('div', { class: 'line' }, cell('name', { placeholder: 'Description', value: l.name ?? '', 'aria-label': 'Description' }), cell('qty', { type: 'number', step: 'any', value: l.qty ?? 1, 'aria-label': 'Quantity' }), cell('price', { type: 'number', step: '0.01', value: l.price != null ? l.price / 100 : '', placeholder: 'Price', 'aria-label': 'Price' }),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', class: 'opt', checked: l.optional ? true : null, onchange: () => add.total() }), 'optional'), h('button', { type: 'button', class: 'ghost', 'aria-label': 'Remove line', onclick: () => { row.remove(); add.total() } }, '×'))
    row.meta = { unit: l.unit, cost: l.cost ?? 0 }
    rows.append(row); add.total()
  }
  const read = () => [...rows.children].map((r) => ({ ...r.meta, name: r.querySelector('.name').value, qty: Number(r.querySelector('.qty').value), price: toCents(r.querySelector('.price').value), optional: r.querySelector('.opt').checked }))
  add.total = () => { sum.textContent = 'Before tax: ' + cash(read().filter((l) => !l.optional).reduce((s, l) => s + Math.round(l.qty * (l.price || 0)), 0)) }
  const book = select('item', [['', 'Add from price book…'], ...items.map((x) => [x.id, `${x.name} · ${cash(x.price)}/${x.unit}`])], '')
  book.addEventListener('change', () => { const x = items.find((i) => i.id === book.value); if (x) add(x); book.value = '' })
  if (q) q.lines.forEach(add); else add()
  const d = dialog(q ? `Edit quote ${q.n}` : 'New quote', form([h('div', { class: 'row' }, field('Customer', input('customer', { required: true, value: q?.customer })), field('Email', input('email', { type: 'email', required: true, value: q?.email }))), field('Job', input('title', { required: true, value: q?.title })), book, rows, h('div', { class: 'row between' }, h('button', { type: 'button', onclick: () => add() }, 'Add line'), sum), h('div', { class: 'row' }, field('Tax %', input('tax', { type: 'number', value: q?.tax ?? state.data.tax })), field('Deposit %', input('deposit', { type: 'number', value: q?.deposit ?? 30 }))), field('Note to customer', h('textarea', { name: 'note', rows: 2 }, q?.note ?? ''))], 'Save quote', async (v) => {
    const r = await api('/quotes' + (q ? '/' + q.n : ''), q ? 'PATCH' : 'POST', { ...v, tax: Number(v.tax), deposit: Number(v.deposit), lines: read() })
    d.close(); await state.show(); await openQuote(state, r.number)
  }))
}

async function openQuote(state, n) {
  const q = await api('/quotes/' + n)
  const d = dialog(`Quote ${q.n} · v${q.version}`, h('div', { class: 'stack' },
    h('div', { class: 'row between' }, h('b', {}, `${q.customer} · ${q.title}`), badge(q.status, tone[q.status])),
    table(['Line', 'Qty', 'Price', 'Amount'], q.lines.map((l) => tr([l.name + (l.optional ? (l.chosen ? ' (chosen)' : ' (optional)') : ''), `${l.qty} ${l.unit}`, cash(l.price), cash(Math.round(l.qty * l.price))])), ''),
    h('p', {}, `Total ${cash(q.total)} including ${cash(q.tax === 0 ? 0 : q.total - q.net)} tax · deposit ${cash(q.depositDue)} · margin ${q.margin}%`),
    !!q.signed && h('p', {}, `Accepted by ${q.signed}`), !!q.reason && h('p', {}, `Declined: ${q.reason}`), !!q.expires && h('p', { class: 'muted' }, `Valid until ${q.expires}${q.viewed ? ` · opened ${when(q.viewed)}` : ''}`),
    h('div', { class: 'row' }, q.status !== 'accepted' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/quotes/${n}/send`, 'POST', {}); d.close(); toast('Sent'); await state.show() }) }, q.status === 'draft' ? 'Send to customer' : 'Send again'),
      q.status !== 'accepted' && h('button', { onclick: guard(async () => { d.close(); await editor(state, q) }) }, 'Edit'),
      q.status !== 'draft' && h('a', { href: '/?quote=' + q.token, target: '_blank' }, 'Customer view')),
    q.history.length > 0 && h('p', { class: 'muted' }, 'Earlier versions: ' + q.history.map((v) => `v${v.version} ${cash(v.total)}`).join(', '))))
}

const screens = {
  quotes: { label: 'Quotes', async render(state) {
    const rows = await api('/quotes')
    return [head('Quotes', h('button', { class: 'primary', onclick: guard(() => editor(state)) }, 'New quote')),
      h('div', { class: 'tickets' }, rows.map((q) => h('button', { class: 'slip ' + q.status, onclick: guard(() => openQuote(state, q.number)) }, h('small', {}, `#${q.number}${q.version > 1 ? ' v' + q.version : ''}`), h('b', {}, q.customer), h('span', {}, q.title), h('strong', {}, cash(q.total)), badge(q.status, tone[q.status])))), !rows.length && h('p', { class: 'muted' }, 'Write your first quote.')]
  } },
  book: { label: 'Price book', async render(state) {
    const items = await api('/items')
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New item', form([field('Name', input('name', { required: true })), field('Unit', input('unit', { value: 'each' })), field(`Price (${currency})`, input('price', { type: 'number', step: '0.01', required: true })), field('Your cost', input('cost', { type: 'number', step: '0.01', value: 0 }))], 'Add', async (v) => { await api('/items', 'POST', { ...v, price: toCents(v.price), cost: toCents(v.cost) }); d.close(); await state.show() })) }
    return [head('Price book', boss && h('button', { class: 'primary', onclick: add }, 'New item')), table(['Item', 'Unit', 'Price', 'Cost', ''], items.map((x) => tr([x.name, x.unit, cash(x.price), cash(x.cost), boss && h('button', { class: 'ghost', onclick: guard(async () => { await api('/items/' + x.id, 'DELETE'); await state.show() }) }, 'Remove')])), 'Add the things you quote often.')]
  } },
  reports: { label: 'Reports', owner: true, async render(state) {
    const r = await api('/report')
    return [head('Reports'), h('div', { class: 'stats' }, stat('Awaiting an answer', cash(r.waiting)), stat('Accepted', cash(r.won)), stat('Win rate', r.rate == null ? '—' : r.rate + '%')),
      h('h2', {}, 'To chase'), table(['#', 'Customer', 'Total', 'Valid until', 'Opened'], r.chase.map((q) => tr([q.number, q.customer, cash(q.total), q.expires, q.viewed ? when(q.viewed) : 'not yet'], guard(() => openQuote(state, q.number)))), 'Nothing waiting.'), bars('Why quotes were declined', r.reasons)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Business'), form([field('Name', input('business', { value: state.data.business, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 })), field('Usual tax %', input('tax', { type: 'number', value: state.data.tax })), field('Quotes last (days)', input('valid', { type: 'number', value: state.data.valid })), field('Terms', h('textarea', { name: 'terms', rows: 3 }, state.data.terms))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function customer(token) {
  const q = await api('/public/quote/' + token)
  currency = q.currency
  const open = ['sent', 'viewed'].includes(q.status)
  const picked = new Set(q.lines.filter((l) => l.optional && l.chosen).map((l) => l.id))
  const total = h('strong', { class: 'sum' })
  const sum = () => { const net = q.lines.filter((l) => !l.optional || picked.has(l.id)).reduce((s, l) => s + Math.round(l.qty * l.price), 0); const all = net + Math.round(net * q.taxRate / 100); total.textContent = `Total ${cash(all)}${q.deposit ? ` · deposit ${cash(Math.round(all * q.deposit / 100))}` : ''}` }
  const answer = guard(async (body) => { await api('/public/quote/' + token, 'POST', { ...body, version: q.version }); await customer(token) })
  sum()
  swap(root, h('div', { class: 'page stack paper' }, h('p', { class: 'muted' }, `${q.business} · quote ${q.number}`), h('h1', {}, q.title), h('p', {}, 'For ' + q.customer), !!q.note && h('p', {}, q.note),
    table(['Item', 'Qty', 'Amount'], q.lines.map((l) => tr([l.optional ? h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: picked.has(l.id) ? true : null, disabled: open ? null : true, onchange: (e) => { e.target.checked ? picked.add(l.id) : picked.delete(l.id); sum() } }), l.name + ' (optional)') : l.name, `${l.qty} ${l.unit}`, cash(Math.round(l.qty * l.price))])), ''),
    total, h('p', { class: 'muted' }, `Includes ${q.taxRate}% tax. ${q.terms} Valid until ${q.expires}.`),
    q.status === 'accepted' ? h('p', { class: 'stamp' }, `Accepted by ${q.signed}`) : !open ? badge(q.status, 'bad') : h('div', { class: 'card stack' }, form([field('Type your full name to accept', input('signed', { required: true, autocomplete: 'name' }))], 'Accept quote', (v) => answer({ accept: true, signed: v.signed, options: [...picked] })), h('button', { class: 'ghost', onclick: () => { const reason = prompt('May we ask why?'); if (reason !== null) answer({ accept: false, reason }) } }, 'No thank you'))))
}

const token = new URLSearchParams(location.search).get('quote')
const { show } = shell({ root, appName: 'Quotesmith', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.business, ...s } } })
guard(() => (token ? customer(token) : show()))()
