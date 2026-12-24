import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['received', 'washing', 'drying', 'ready']

async function counter(state) {
  const prices = await api('/prices')
  const total = h('p', { class: 'quote', role: 'status' }, cash(0))
  const qty = prices.map((p) => ({ p, el: input('q_' + p.id, { type: 'number', min: 0, step: p.unit === 'kg' ? '0.1' : '1', placeholder: '0' }) }))
  const express = h('input', { type: 'checkbox', name: 'express' })
  const sum = () => { const t = qty.reduce((s, x) => s + Math.round((Number(x.el.value) || 0) * x.p.price), 0); total.textContent = cash(express.checked ? Math.round(t * (1 + state.data.express / 100)) : t) }
  const f = form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Phone', input('phone', { required: true }))), qty.map((x) => field(`${x.p.name} (${cash(x.p.price)} / ${x.p.unit})`, x.el)), h('label', { class: 'row' }, express, `Same day, +${state.data.express}%`), field('Note', input('note')), total], 'Print ticket', async (v) => {
    const r = await api('/orders', 'POST', { name: v.name, phone: v.phone, note: v.note, express: express.checked, items: qty.map((x) => ({ id: x.p.id, qty: Number(x.el.value) || 0 })) })
    d.close(); await state.show(); await open(state, r.number)
  })
  f.addEventListener('input', sum)
  const d = dialog('New ticket', f)
}

async function open(state, n) {
  const o = await api('/orders/' + n)
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const post = (what, body) => guard(async () => { await api(`/orders/${n}/${what}`, 'POST', body ?? {}); await again() })
  const d = dialog('Ticket ' + o.n, h('div', { class: 'stack' }, h('div', { class: 'ticketno' }, '#' + o.n), h('p', {}, `${o.name} · ${o.phone}`), h('p', {}, `${o.stage}${o.machine ? ' in ' + o.machine : ''}${o.shelf ? ' · shelf ' + o.shelf : ''} · ready by ${o.ready_by}`), !!o.note && h('p', {}, o.note),
    table(['What', 'Qty', 'Price'], o.lines.map((l) => tr([l.name, l.qty, cash(l.amount)])), ''), h('p', {}, h('b', {}, cash(o.total)), ' ', badge(o.paid ? 'paid by ' + o.method : 'not paid', o.paid ? 'good' : 'warn')),
    (o.stage === 'drying' && !o.machine) || (o.stage === 'received' && !o.kg) ? form([field('Shelf', input('shelf', { required: true }))], 'Ready on shelf', async (v) => { await api(`/orders/${n}/ready`, 'POST', v); await again() }) : null,
    h('div', { class: 'row' }, !o.paid && h('button', { onclick: post('pay', { method: 'cash' }) }, 'Paid cash'), !o.paid && h('button', { onclick: post('pay', { method: 'card' }) }, 'Paid card'), o.stage === 'ready' && h('button', { class: 'primary', onclick: post('collect') }, 'Hand over')),
    h('a', { href: '/?order=' + o.token, target: '_blank' }, 'Customer’s page')))
}

const screens = {
  orders: { label: 'Tickets', async render(state) {
    const [rows, machines] = await Promise.all([api('/orders'), api('/machines')])
    const found = h('div')
    const find = guard(async (e) => { const q = e.target.value.trim(); found.replaceChildren(q ? table(['#', 'Name', 'Stage', 'Total'], (await api('/find?q=' + encodeURIComponent(q))).map((o) => tr([o.n, o.name, o.stage, cash(o.total)], guard(() => open(state, o.n)))), 'No ticket matches.') : '') })
    return [head('Tickets', h('input', { type: 'search', placeholder: 'Ticket, name or phone', 'aria-label': 'Find a ticket', style: 'width:auto', onchange: find }), h('button', { class: 'primary', onclick: guard(() => counter(state)) }, 'New ticket')), found,
      h('div', { class: 'drums' }, machines.map((m) => h('div', { class: 'drum' + (m.order_n ? (m.left ? ' spin' : ' done') : '') }, h('div', { class: 'glass' }, h('b', {}, m.order_n ? '#' + m.order_n : '')), h('span', {}, m.name), h('small', {}, m.order_n ? (m.left ? `${m.left} min` : 'finished') : `free · ${m.kg} kg`),
        m.order_n ? !m.left && h('button', { onclick: guard(async () => { await api(`/machines/${m.id}/unload`, 'POST', {}); await state.show() }) }, 'Empty') : (() => { const list = rows.filter((o) => !o.machine && o.kg > 0 && o.kg <= m.kg && o.stage === (m.kind === 'wash' ? 'received' : 'washing')); return list.length > 0 && h('select', { 'aria-label': 'Load ' + m.name, onchange: guard(async (e) => { if (!e.target.value) return; await api(`/machines/${m.id}/load`, 'POST', { order: Number(e.target.value) }); await state.show() }) }, h('option', { value: '' }, 'Load…'), list.map((o) => h('option', { value: o.n }, `#${o.n} · ${o.kg} kg`))) })()))),
      h('div', { class: 'rails' }, STAGES.map((s) => h('section', {}, h('h3', {}, s), rows.filter((o) => o.stage === s).map((o) => h('button', { class: 'tag' + (o.express ? ' express' : ''), onclick: guard(() => open(state, o.n)) }, h('b', {}, '#' + o.n), h('span', {}, o.name), h('small', {}, o.shelf ? 'shelf ' + o.shelf : 'by ' + o.ready_by.slice(5)), !!o.late && badge('late', 'bad'), !!o.paid && badge('paid', 'good'))))))]
  } },
  till: { label: 'Till', owner: true, async render() {
    const t = await api('/till')
    return [head('Till'), h('div', { class: 'stats' }, stat('Still to be paid', cash(t.unpaid))), table(['Day', 'Orders', 'Kilos', 'Cash', 'Total'], t.days.map((d) => tr([d.day, d.orders, d.kg, cash(d.cash), cash(d.total)])), 'Nothing collected yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const prices = await api('/prices')
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: state.data.shop, required: true })), field('Days to turn round', input('days', { type: 'number', value: state.data.days })), field('Same-day surcharge %', input('express', { type: 'number', value: state.data.express })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), h('div', { class: 'card stack' }, h('h2', {}, 'Price list'), table(['What', 'Unit', 'Price'], prices.map((p) => tr([p.name, p.unit, cash(p.price)])), ''), form([h('div', { class: 'row' }, field('What', input('name', { required: true })), field('Unit', select('unit', [['item', 'item'], ['kg', 'kg']], 'item')), field('Price', input('price', { type: 'number', step: '0.01', required: true })))], 'Add', async (v) => { await api('/prices', 'POST', { ...v, price: toCents(v.price) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function customer(token) {
  const o = await api('/public/order/' + token)
  currency = o.currency
  const at = [...STAGES, 'collected'].indexOf(o.stage)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.shop), h('div', { class: 'ticketno' }, '#' + o.number), h('ol', { class: 'progress' }, STAGES.map((s, i) => h('li', { class: i <= at ? 'done' : '' }, s))), h('p', {}, o.stage === 'ready' ? 'Ready to collect.' : o.stage === 'collected' ? 'Collected. Thank you.' : `Promised by ${o.readyBy}.`), h('ul', {}, o.lines.map((l) => h('li', {}, `${l.name} × ${l.qty} — ${cash(l.amount)}`))), h('p', {}, `${cash(o.total)} · ${o.paid ? 'paid' : 'pay on collection'}`)))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Washcycle', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.shop, ...s } } })
guard(() => (q.has('order') ? customer(q.get('order')) : app.show()))()
