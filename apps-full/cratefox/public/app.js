import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { 'in stock': 'good', low: 'warn', 'back soon': '' }
const crate = new Map()

async function shop() {
  const s = await api('/public/shop')
  currency = s.currency
  const change = (p, by) => guard(async () => { const n = Math.max(0, Math.min(p.max, (crate.get(p.id) ?? 0) + by)); n ? crate.set(p.id, n) : crate.delete(p.id); await shop() })
  const goods = s.products.reduce((a, p) => a + (crate.get(p.id) ?? 0) * p.price, 0)
  const fee = goods >= s.freeOver ? 0 : s.delivery
  const wait = (p) => () => { const d = dialog(`Tell me when ${p.name} is back`, form([field('Email', input('email', { type: 'email', required: true }))], 'Notify me', async (v) => { await api('/public/wait', 'POST', { product: p.id, email: v.email }); d.close(); toast('We will write') })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.shop), h('p', {}, `Small batches, sent once a week. Order now, ships ${s.dispatch}.`), h('div', { class: 'shelf' }, s.products.map((p, i) => h('article', { class: 'jar ' + p.stage.replace(' ', '-'), style: `--i:${i};--hue:${(i * 67) % 360}` }, h('div', { class: 'label' }, h('small', {}, p.maker), h('b', {}, p.name), h('small', {}, p.size)), h('div', { class: 'row' }, h('b', {}, cash(p.price)), badge(p.stage, tone[p.stage])), p.max ? h('div', { class: 'row' }, crate.has(p.id) && h('button', { onclick: change(p, -1), 'aria-label': 'Remove one ' + p.name }, '−'), crate.has(p.id) && h('b', {}, crate.get(p.id)), h('button', { class: 'primary', onclick: change(p, 1) }, 'Add')) : h('button', { onclick: wait(p) }, 'Notify me')))),
    crate.size > 0 && h('div', { class: 'card crate' }, h('h2', {}, `Your crate · ${cash(goods + fee)}`), h('p', {}, fee ? `Delivery ${cash(fee)}. Free over ${cash(s.freeOver)}.` : 'Delivery is free.'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Address', input('address', { required: true })), field('Postcode', input('postcode', { required: true })))], 'Order, pay by invoice', async (v) => { const r = await api('/public/order', 'POST', { ...v, items: [...crate].map(([product, qty]) => ({ product, qty })) }); crate.clear(); location.search = '?order=' + r.token }))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  currency = o.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, o.state === 'cancelled' ? 'bad' : 'good'), h('p', {}, o.state === 'shipped' ? `Tracking ${o.tracking}` : `Ships ${o.dispatch}`), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.name}`)), h('p', {}, `Goods ${cash(o.goods)} + delivery ${cash(o.delivery)} = ${cash(o.goods + o.delivery)}`), badge(o.paid ? 'paid' : 'payment due', o.paid ? 'good' : 'warn'), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel this order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel order')))
}

const screens = {
  dispatch: { label: 'Dispatch', async render(state) {
    const d = await api('/shop')
    currency = d.currency
    const post = async (o, what, body = {}) => { await api(`/orders/${o.id}/${what}`, 'POST', body); await state.show() }
    return [head(`Dispatch ${d.dispatch}`, h('a', { href: '/?shop', target: '_blank' }, 'Shop page'), h('button', { onclick: () => window.print() }, 'Print')), h('div', { class: 'card' }, h('h2', {}, 'Pick this'), table(['Product', 'Units'], d.packing.map((p) => tr([p.name, p.qty])), 'Nothing to pack.')), table(['Order', 'Ships', 'Name', 'Items', 'Total', ''], d.orders.map((o) => tr([o.ref, o.dispatch, `${o.name}, ${o.postcode}`, o.lines.map((l) => `${l.qty} × ${l.name}`).join(', '), cash(o.total), o.state !== 'ordered' ? badge(`${o.state} ${o.tracking}`, o.state === 'shipped' ? 'good' : 'bad') : h('div', { class: 'row' }, !o.paid && h('button', { onclick: guard(() => post(o, 'paid')) }, 'Paid'), o.paid && h('button', { class: 'primary', onclick: guard(async () => { const tracking = prompt('Tracking number'); if (tracking) await post(o, 'ship', { tracking }) }) }, 'Shipped'), state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (confirm(`Cancel ${o.ref}?`)) await post(o, 'cancel') }) }, 'Cancel'))])), 'No orders yet.')]
  } },
  stock: { label: 'Stock', async render(state) {
    const d = await api('/shop')
    currency = d.currency
    const boss = state.me.role === 'owner'
    return [head('Stock'), table(['Product', 'Maker', 'Price', 'In stock', 'Waiting', ''], d.products.map((p) => tr([p.name, p.maker, cash(p.price), badge(String(p.stock), tone[p.stage]), p.waiting || '', h('div', { class: 'row' }, h('button', { onclick: guard(async () => { const add = prompt(`Units of ${p.name} added`, 12); if (add) { await api(`/products/${p.id}/restock`, 'POST', { add: Number(add) }); await state.show() } }) }, 'Restock'), boss && h('button', { onclick: guard(async () => { if (confirm(`Stop selling ${p.name}?`)) { await api(`/products/${p.id}/retire`, 'POST', {}); await state.show() } }) }, 'Retire'))])), 'No products yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Product', input('name', { required: true })), field('Maker', input('maker', { required: true })), field('Size', input('size', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Stock', input('stock', { type: 'number', value: 0 })))], 'Add or update', async (v) => { await api('/products', 'POST', { ...v, price: toCents(v.price), stock: Number(v.stock) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Dispatch weekday, 0 = Sunday', input('dispatchDay', { type: 'number', min: 0, max: 6, value: s.dispatchDay })), field('Cut-off, days before', input('cutoffDays', { type: 'number', min: 0, value: s.cutoffDays }))), h('div', { class: 'row' }, field('Delivery, in cents', input('delivery', { type: 'number', value: s.delivery })), field('Free over, in cents', input('freeOver', { type: 'number', value: s.freeOver }))), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Cratefox', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.shop, ...s } } })
guard(() => (q.has('shop') ? shop() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
