import { $, h, api, field, input, form, swap, toast } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const rails = () => h('div', { class: 'line', 'aria-hidden': 'true' }, h('span', {}, '🚆'), h('i'))
const tone = { ordered: 'warn', making: '', served: 'good', cancelled: 'bad' }
const picker = (items, currency, basket) => h('div', { class: 'goods' }, items.map((p) => { const count = h('b', {}, basket[p.id] ? `×${basket[p.id]}` : ''); return h('button', { type: 'button', class: 'good', disabled: p.available === false || p.left === 0, onclick: () => { basket[p.id] = ((basket[p.id] ?? 0) + 1) % 7; count.textContent = basket[p.id] ? `×${basket[p.id]}` : '' } }, h('span', {}, p.name), h('small', {}, `${money(p.price, currency)}${p.left === undefined ? '' : ` · ${p.left} left`}`), count) }))
const lines = (basket) => Object.entries(basket).filter(([, q]) => q).map(([id_, qty]) => ({ id: id_, qty }))

async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `Seat ${o.seat}`)), h('main', { class: 'stack' }, rails(), sheet('', h('div', { class: 'row between' }, h('strong', {}, 'Your order'), badge(o.state, tone[o.state])), o.lines.map((l) => h('p', {}, `${l.name} ×${l.qty}`)), h('p', {}, `${money(o.total, o.currency)}, paid to the crew`)), h('button', { onclick: guard(() => orderPage(token)) }, 'Check again'))))
}

async function menuPage(code) {
  const d = await api('/public/menu/' + code)
  const basket = {}
  const seat = input('seat', { required: true, 'aria-label': 'Coach and seat' })
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.line} · ${d.service}`)), h('main', { class: 'stack' }, rails(), h('p', { class: 'muted' }, 'Tap to add. Pay when it arrives.'), picker(d.items, d.currency, basket), sheet('', form([field('Coach and seat, e.g. B 24', seat)], 'Order to my seat', async () => { if (!lines(basket).length) return toast('Choose something first'); const r = await api('/public/menu/' + code, 'POST', { seat: seat.value, items: lines(basket) }); location.href = `/?order=${r.token}` })))))
}

const tabs = {
  orders: { label: 'Orders', icon: '🧾', async render(state) {
    const d = await api('/trolley')
    if (!d.trip) return [rails(), sheet('No trolley out', h('p', {}, 'Load one on the Trolley tab.'))]
    const go = (o, body) => guard(async () => { await api(`/orders/${o.id}`, 'POST', body); await state.show() })
    state.basket ??= {}
    const seat = input('seat', { required: true, 'aria-label': 'Coach and seat' })
    const open = d.trip.orders.filter((o) => o.stage === 'ordered' || o.stage === 'making').reverse()
    return [rails(), h('a', { href: `/?menu=${d.trip.code}`, target: '_blank' }, 'Passenger menu for this trip'), ...open.map((o) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `Seat ${o.seat}`), badge(o.stage, tone[o.stage])), h('p', {}, o.lines.map((l) => `${l.name} ×${l.qty}`).join(', ')), h('p', { class: 'muted' }, money(o.total, d.currency)), h('div', { class: 'row' }, o.stage === 'ordered' ? h('button', { class: 'primary', onclick: go(o, {}) }, 'Start making') : [h('button', { class: 'primary', onclick: go(o, { paid: 'card' }) }, 'Served, card'), h('button', { onclick: go(o, { paid: 'cash' }) }, 'Served, cash')], h('button', { class: 'ghost', onclick: () => { if (confirm('Cancel this order?')) go(o, { cancel: true })() } }, 'Cancel')))), !open.length && sheet('', h('p', {}, 'No orders waiting.')), sheet('Take an order', picker(d.trip.stock, d.currency, state.basket), form([field('Coach and seat', seat)], 'Add order', async () => { if (!lines(state.basket).length) return toast('Tap something first'); await send('/orders', 'POST', { seat: seat.value, items: lines(state.basket), ref: crypto.randomUUID() }); state.basket = {}; await state.show() }))]
  } },
  trolley: { label: 'Trolley', icon: '🛒', async render(state) {
    const d = await api('/trolley')
    const own = state.me.role === 'owner'
    const past = d.past.map((t) => h('div', { class: 'card' }, h('strong', {}, `${t.date} · ${t.service}`), h('p', { class: 'muted' }, `Cash ${money(t.takings.cash, d.currency)} · card ${money(t.takings.card, d.currency)}`), t.difference ? h('p', { class: 'error' }, `Cash ${t.difference < 0 ? 'short' : 'over'} ${money(Math.abs(t.difference), d.currency)}`) : null, t.missing.map((m) => h('p', { class: 'error' }, `${m.name}: ${m.short > 0 ? `${m.short} unaccounted for` : `${-m.short} extra`}`))))
    const prices = own && sheet('Menu and prices', form([field('Item', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))], 'Save item', async (v) => { await api('/menu', 'POST', { name: v.name, price: toCents(v.price) }); await state.show() }), d.menu.map((m) => h('div', { class: 'row between' }, `${m.name} · ${money(m.price, d.currency)}`, h('button', { class: 'ghost', 'aria-label': `Remove ${m.name}`, onclick: guard(async () => { await api(`/menu/${m.id}`, 'DELETE'); await state.show() }) }, '✕'))))
    const box = h('div', {})
    if (d.trip) {
      box.append(form([...d.trip.stock.map((s) => field(`${s.name} left (expect ${s.left})`, input(s.id, { type: 'number', min: 0, required: true }))), field('Cash taken', input('cash', { type: 'number', step: '0.01', required: true }))], 'Close the trolley', async (v) => { await api('/trips/close', 'POST', { counts: v, cash: toCents(v.cash) }); await state.show() }))
      return [sheet(`Out now: ${d.trip.service}`, box), ...past, prices]
    }
    box.append(form([field('Service', input('service', { required: true, placeholder: '07:12 to the coast' })), ...d.menu.map((m) => field(m.name, input(m.id, { type: 'number', min: 0, value: 12 })))], 'Take trolley out', async (v) => { await api('/trips', 'POST', { service: v.service, loads: v }); await state.show('orders') }))
    return [sheet('Load the trolley', box), ...past, prices]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('menu')) guard(() => menuPage(q.get('menu')))()
else if (q.has('order')) guard(() => orderPage(q.get('order')))()
else phone({ root, appName: 'Onboard Snacks', tabs }).show()
