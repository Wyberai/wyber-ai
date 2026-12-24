import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = (i) => (i.overdue ? 'bad' : { paid: 'good', part_paid: 'warn' }[i.status] ?? '')
const label = (i) => (i.overdue ? 'overdue' : i.status)
let filter = 'all'

function editor(state, clients, existing) {
  if (!clients.length) return toast('Add a client first', true)
  const rows = h('div', { class: 'stack' })
  const total = h('strong')
  const addLine = (l = { description: '', quantity: 1, price: 0, taxRate: Number(state.data.tax_rate) }) => {
    const row = h('div', { class: 'lines' },
      h('input', { placeholder: 'What for', 'aria-label': 'Description', value: l.description, required: true }),
      h('input', { type: 'number', min: 0.01, step: 'any', 'aria-label': 'Quantity', value: l.quantity }),
      h('input', { type: 'number', min: 0, step: '0.01', 'aria-label': 'Price', value: l.price / 100 }),
      h('input', { type: 'number', min: 0, max: 100, step: 'any', 'aria-label': 'Tax percent', value: l.taxRate }),
      h('button', { type: 'button', class: 'ghost', 'aria-label': 'Remove line', onclick: () => { row.remove(); sum() } }, '✕'))
    row.addEventListener('input', () => sum())
    rows.append(row)
    sum()
  }
  const read = () => [...rows.children].map((r) => { const [d, q, p, t] = r.querySelectorAll('input'); return { description: d.value, quantity: Number(q.value), price: toCents(p.value), taxRate: Number(t.value) } })
  const discount = input('discount', { type: 'number', min: 0, max: 100, value: existing?.discount ?? 0, oninput: () => sum() })
  function sum() {
    let sub = 0, tax = 0
    const off = Number(discount.value || 0) / 100
    for (const l of read()) { const a = Math.round(l.quantity * l.price); sub += a; tax += Math.round((a * (1 - off) * l.taxRate) / 100) }
    total.textContent = `Total ${cash(sub - Math.round(sub * off) + tax)}`
  }
  const d = dialog(existing ? 'Edit draft' : 'New invoice', form([
    field('Client', select('clientId', clients.map((c) => [c.id, c.name]), existing?.clientId ?? clients[0].id)),
    h('div', { class: 'muted' }, 'Description · quantity · price · tax %'), rows,
    h('button', { type: 'button', onclick: () => addLine() }, 'Add line'),
    field('Discount %', discount),
    field('Due date (blank uses your terms)', input('due', { type: 'date', value: existing?.due })),
    field('Repeat every', select('repeatDays', [['0', 'Does not repeat'], ['7', 'Week'], ['30', '30 days'], ['91', 'Quarter'], ['365', 'Year']], String(existing?.repeatDays ?? 0))),
    field('Note to client', h('textarea', { name: 'notes', rows: 2 }, existing?.notes ?? '')), total,
  ], 'Save draft', async (v) => {
    const body = { ...v, discount: Number(v.discount), repeatDays: Number(v.repeatDays), lines: read() }
    const saved = await api('/invoices' + (existing ? '/' + existing.id : ''), existing ? 'PUT' : 'POST', body)
    d.close(); await state.show(); await open(state, saved.id)
  }))
  for (const l of existing?.lines ?? []) addLine(l)
  if (!existing) addLine()
}

const sheet = (i, from, client) => h('div', { class: 'sheet stack' },
  h('div', { class: 'row between' }, h('div', {}, h('h2', {}, from.business), h('div', { class: 'muted' }, from.address)), h('div', {}, h('h1', {}, i.number ?? 'Draft'), badge(label(i), tone(i)))),
  h('div', { class: 'row between' }, h('div', {}, h('div', { class: 'muted' }, 'Billed to'), h('b', {}, client.name), h('div', { class: 'muted' }, client.address)), h('div', { class: 'muted' }, i.issued ? `Issued ${i.issued}` : 'Not sent yet', h('br'), `Due ${i.due}`)),
  h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Description', 'Qty', 'Price', 'Tax', 'Amount'].map((x) => h('th', {}, x)))), h('tbody', {}, i.lines.map((l) => tr([l.description, l.quantity, cash(l.price), l.taxRate + '%', cash(Math.round(l.quantity * l.price))]))))),
  h('div', { class: 'totals' }, h('div', {}, 'Subtotal', h('span', {}, cash(i.subtotal))), i.discount > 0 && h('div', {}, `Discount ${i.discount}%`, h('span', {}, '−' + cash(Math.round((i.subtotal * i.discount) / 100)))),
    h('div', {}, 'Tax', h('span', {}, cash(i.tax))), h('div', {}, 'Total', h('span', {}, cash(i.total))), i.paid > 0 && h('div', {}, 'Paid', h('span', {}, '−' + cash(i.paid))), h('div', { class: 'due' }, 'Due', h('span', {}, cash(i.balance ?? i.total)))),
  !!i.notes && h('p', {}, i.notes), !!from.payTo && h('p', { class: 'muted' }, 'How to pay: ' + from.payTo))

async function open(state, iid) {
  const [i, clients] = await Promise.all([api('/invoices/' + iid), api('/clients')])
  const client = clients.find((c) => c.id === i.clientId) ?? { name: i.client }
  const act = (path, method = 'POST', body = {}) => guard(async () => { await api(`/invoices/${iid}${path}`, method, body); d.close(); await state.show(); if (method !== 'DELETE') await open(state, iid) })
  const paying = ['sent', 'part_paid'].includes(i.status)
  const d = dialog(i.number ?? 'Draft invoice', h('div', { class: 'stack' },
    sheet(i, { business: state.data.business, address: state.data.address, payTo: state.data.pay_to }, client),
    h('div', { class: 'row' }, i.status === 'draft' && [h('button', { class: 'primary', onclick: act('/send') }, 'Send'), h('button', { onclick: guard(async () => { d.close(); editor(state, clients, i) }) }, 'Edit'), h('button', { onclick: act('', 'DELETE') }, 'Delete draft')],
      i.status !== 'draft' && h('a', { href: '/?invoice=' + i.token, target: '_blank' }, 'Client view and print'),
      paying && !i.paid && state.me.role === 'owner' && h('button', { onclick: () => confirm('Void this invoice?') && act('/void')() }, 'Void')),
    paying && form([h('div', { class: 'row' }, input('amount', { type: 'number', step: '0.01', min: 0.01, value: i.balance / 100, 'aria-label': 'Amount received', style: 'width:9rem' }), select('method', ['Bank transfer', 'Card', 'Cash', 'Cheque'].map((m) => [m, m]), 'Bank transfer'), input('date', { type: 'date', 'aria-label': 'Date received', style: 'width:auto' }))], 'Record payment', async (v) => { await api(`/invoices/${iid}/payments`, 'POST', { ...v, amount: toCents(v.amount) }); d.close(); await state.show(); toast('Payment recorded') }),
    i.payments.length > 0 && table(['Date', 'Method', 'Amount'], i.payments.map((p) => tr([p.date, p.method, cash(p.amount)])), '')))
}

const screens = {
  invoices: { label: 'Invoices', async render(state) {
    const [rows, clients] = await Promise.all([api('/invoices'), api('/clients')])
    const shown = rows.filter((i) => filter === 'all' || (filter === 'overdue' ? i.overdue : filter === 'open' ? ['sent', 'part_paid'].includes(i.status) : i.status === filter))
    return [head('Invoices', h('button', { onclick: () => downloadCsv('invoices.csv', [['number', 'client', 'issued', 'due', 'status', 'total', 'paid'], ...rows.map((i) => [i.number, i.client, i.issued, i.due, i.status, i.total / 100, i.paid / 100])]) }, 'Export CSV'), h('button', { class: 'primary', onclick: () => editor(state, clients) }, 'New invoice')),
      h('div', { class: 'row' }, ['all', 'draft', 'open', 'overdue', 'paid'].map((f) => h('button', { class: filter === f ? 'primary' : '', onclick: () => { filter = f; state.show() } }, f))),
      table(['Number', 'Client', 'Due', 'Status', 'Total', 'Balance'], shown.map((i) => tr([i.number ?? 'Draft', i.client, i.due, badge(label(i), tone(i)), cash(i.total), cash(i.balance)], guard(() => open(state, i.id)))), 'No invoices here yet.')]
  } },
  clients: { label: 'Clients', async render(state) {
    const rows = await api('/clients')
    const edit = (c) => {
      const d = dialog(c ? c.name : 'New client', h('div', { class: 'stack' }, form([field('Name', input('name', { required: true, value: c?.name })), field('Email', input('email', { type: 'email', required: true, value: c?.email })), field('Address', h('textarea', { name: 'address', rows: 3 }, c?.address ?? ''))], 'Save', async (v) => { await api('/clients' + (c ? '/' + c.id : ''), c ? 'PATCH' : 'POST', v); d.close(); await state.show() }),
        c && state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (!confirm('Archive this client? Their invoices stay.')) return; await api('/clients/' + c.id, 'DELETE'); d.close(); await state.show() }) }, 'Archive')))
    }
    return [head('Clients', h('button', { class: 'primary', onclick: () => edit() }, 'New client')), table(['Name', 'Email', 'Owes'], rows.map((c) => tr([c.name, c.email, cash(c.owing)], () => edit(c))), 'Add your first client.')]
  } },
  expenses: { label: 'Expenses', async render(state) {
    const rows = await api('/expenses')
    const add = () => { const d = dialog('New expense', form([field('Supplier', input('supplier', { required: true })), field('Category', select('category', ['Materials', 'Travel', 'Software', 'Rent', 'Wages', 'Other'].map((x) => [x, x]), 'Materials')), field('Amount', input('amount', { type: 'number', step: '0.01', min: 0.01, required: true })), field('Date', input('date', { type: 'date' })), field('Note', input('note'))], 'Save', async (v) => { await api('/expenses', 'POST', { ...v, amount: toCents(v.amount) }); d.close(); await state.show() })) }
    return [head('Expenses', h('button', { class: 'primary', onclick: add }, 'New expense')), table(['Date', 'Supplier', 'Category', 'Note', 'Amount', ''], rows.map((e) => tr([e.date, e.supplier, e.category, e.note, cash(e.amount), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this expense?')) { await api('/expenses/' + e.id, 'DELETE'); await state.show() } }) }, 'Delete')])), 'No expenses recorded.')]
  } },
  reports: { label: 'Reports', owner: true, async render(state) {
    const r = await api('/report')
    return [head('Reports', h('button', { onclick: guard(async () => { const x = await api('/daily', 'POST', {}); toast(`${x.raised} repeats raised, ${x.chased} reminders written`); await state.show() }) }, 'Run today’s reminders')),
      h('div', { class: 'stats' }, stat('Owed to you', cash(r.outstanding)), stat('Overdue', cash(r.overdue)), stat('Received', cash(r.received)), stat('Spent', cash(r.spent)), stat('Tax billed', cash(r.taxBilled))),
      h('div', { class: 'split' }, bars('Who is late', r.aging, cash), bars('Spending', r.spendByCategory, cash)),
      table(['Month', 'Received', 'Spent', 'Difference'], r.months.map((m) => tr([m.month, cash(m.received), cash(m.spent), cash(m.received - m.spent)])), 'Record a payment or expense to see months.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Your business'), form([
      field('Name', input('business', { value: s.business, required: true })), field('Address', input('address', { value: s.address })), field('How to pay you', input('pay_to', { value: s.pay_to })),
      field('Currency code', input('currency', { value: s.currency, maxlength: 3 })), field('Invoice number prefix', input('prefix', { value: s.prefix })), field('Days to pay', input('terms_days', { type: 'number', value: s.terms_days })), field('Usual tax %', input('tax_rate', { type: 'number', step: 'any', value: s.tax_rate })),
    ], 'Save', async (v) => { await api('/settings', 'PATCH', v); toast('Saved'); await state.show() })), await adminCards(state.show))]
  } },
}

async function publicView(token) {
  const i = await api('/public/invoice/' + token)
  currency = i.currency
  document.title = `${i.number} · ${i.from.business}`
  swap(root, h('div', { class: 'page stack' }, sheet(i, i.from, i.client), h('div', { class: 'noprint' }, h('button', { class: 'primary', onclick: () => print() }, 'Print or save as PDF'))))
}

const token = new URLSearchParams(location.search).get('invoice')
const { show } = shell({ root, appName: 'Billcrate', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { ...s, title: s.business } } })
guard(() => (token ? publicView(token) : show()))()
