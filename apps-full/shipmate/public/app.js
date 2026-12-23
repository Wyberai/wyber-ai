import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['picking', 'packed', 'dispatched', 'delivered']
const tone = { picking: 'warn', packed: '', dispatched: 'good', delivered: 'good', cancelled: 'bad' }

async function open(state, n) {
  const o = await api('/orders/' + n)
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const post = (what, body) => guard(async () => { await api(`/orders/${n}/${what}`, 'POST', body ?? {}); await again() })
  const code = input('sku', { placeholder: 'Scan or type SKU', autocomplete: 'off' })
  const d = dialog(`Order ${o.ref}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(o.stage, tone[o.stage]), h('span', {}, `${o.name} · ${(o.grams / 1000).toFixed(2)} kg`)), h('p', { class: 'muted' }, o.address),
    h('ul', { class: 'box' }, o.lines.map((l) => h('li', { class: l.packed >= l.qty ? 'in' : '' }, h('code', {}, l.shelf), h('span', {}, `${l.name} (${l.sku})`), h('b', {}, `${l.packed}/${l.qty}`)))),
    o.stage === 'picking' && form([field('Pack by scanning', code)], 'Scan', async (v) => { const r = await api(`/orders/${n}/scan`, 'POST', v); if (!r.left) toast('Box complete'); await again() }),
    o.stage === 'packed' && form([field('Carrier', select('carrierId', o.options.map((c) => [c.id, `${c.name} · ${cash(c.price)} · ${c.days} day(s)`]), o.options[0]?.id)), field('Tracking number', input('tracking', { required: true }))], 'Dispatch', async (v) => { await api(`/orders/${n}/dispatch`, 'POST', v); await again() }),
    o.stage === 'dispatched' && h('button', { class: 'primary', onclick: post('delivered') }, 'Mark delivered'),
    !!o.tracking && h('p', {}, `${o.carrier} · ${o.tracking}`),
    ['dispatched', 'delivered'].includes(o.stage) && form([h('div', { class: 'row' }, field('Return', select('sku', o.lines.map((l) => [l.sku, l.name]), o.lines[0].sku)), field('Qty', input('qty', { type: 'number', value: 1, min: 1 })), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'resell' }), 'Fit to sell again'))], 'Take back', async (v) => { await api(`/orders/${n}/return`, 'POST', { sku: v.sku, qty: Number(v.qty), resell: !!v.resell && v.resell !== 'false' }); toast('Return recorded'); await again() }),
    h('div', { class: 'row' }, h('a', { href: '/?parcel=' + o.token, target: '_blank' }, 'Customer’s page'), state.me.role === 'owner' && ['picking', 'packed'].includes(o.stage) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this order?')) await post('cancel')() }) }, 'Cancel order'))))
  if (o.stage === 'picking') code.focus()
}

const screens = {
  orders: { label: 'Parcels', async render(state) {
    const [rows, products] = await Promise.all([api('/orders'), api('/products')])
    const add = () => { const d = dialog('New order', form([field('Order reference', input('ref', { required: true })), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Address', h('textarea', { name: 'address', rows: 3, required: true })), ...products.map((p) => field(`${p.name} · ${p.stock} in stock`, input('q_' + p.sku, { type: 'number', min: 0, placeholder: '0' })))], 'Add order', async (v) => { await api('/orders', 'POST', { ...v, items: products.filter((p) => Number(v['q_' + p.sku]) > 0).map((p) => ({ sku: p.sku, qty: Number(v['q_' + p.sku]) })) }); d.close(); await state.show() })) }
    return [head('Parcels', h('button', { class: 'primary', onclick: add }, 'New order')), h('div', { class: 'belt' }, STAGES.map((s) => h('section', {}, h('h3', {}, s), rows.filter((o) => o.stage === s).map((o) => h('button', { class: 'parcel', onclick: guard(() => open(state, o.n)) }, h('b', {}, o.ref), h('span', {}, o.name), h('small', {}, `${o.lines.reduce((t, l) => t + l.qty, 0)} items · ${(o.grams / 1000).toFixed(1)} kg`), !!o.tracking && h('code', {}, o.tracking))))))]
  } },
  pick: { label: 'Pick list', async render() {
    const rows = await api('/pick')
    return [head('Pick list', h('button', { onclick: () => print() }, 'Print')), table(['Shelf', 'Item', 'SKU', 'Take', 'For orders'], rows.map((r) => tr([h('b', {}, r.shelf), r.name, r.sku, h('b', {}, r.qty), r.orders])), 'Nothing to pick.')]
  } },
  stock: { label: 'Stock', async render(state) {
    const rows = await api('/products')
    return [head('Stock'), table(['SKU', 'Item', 'Shelf', 'Grams', 'In stock', ''], rows.map((p) => tr([p.sku, p.name, p.shelf, p.grams, p.low ? badge(p.stock, 'bad') : p.stock, h('button', { onclick: guard(async () => { const q = prompt(`How many ${p.name} arrived?`); if (!q) return; await api(`/products/${encodeURIComponent(p.sku)}/receive`, 'POST', { qty: Number(q) }); await state.show() }) }, 'Receive')])), 'No products.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('SKU', input('sku', { required: true })), field('Name', input('name', { required: true })), field('Shelf', input('shelf', { required: true })), field('Grams', input('grams', { type: 'number', required: true })), field('Stock', input('stock', { type: 'number', value: 0 })))], 'Add product', async (v) => { await api('/products', 'POST', { ...v, grams: Number(v.grams), stock: Number(v.stock) }); await state.show() }))]
  } },
  report: { label: 'Carriers', owner: true, async render() {
    const r = await api('/report')
    return [head('Carriers'), h('div', { class: 'stats' }, stat('Sent today', r.today)), table(['Carrier', 'Parcels', 'Postage'], r.carriers.map((c) => tr([c.name, c.parcels, cash(c.cost)])), 'Nothing sent yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: state.data.shop, required: true })), field('Low stock at', input('low', { type: 'number', value: state.data.low })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function parcel(token) {
  const p = await api('/public/parcel/' + token)
  const at = STAGES.indexOf(p.stage)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.shop), h('h1', {}, `Order ${p.ref}`), p.stage === 'cancelled' ? badge('cancelled', 'bad') : h('ol', { class: 'route' }, STAGES.map((s, i) => h('li', { class: i <= at ? 'done' : '' }, s))), !!p.tracking && h('p', {}, `${p.carrier}, tracking ${p.tracking}`), h('ul', {}, p.items.map((i) => h('li', {}, `${i.qty} × ${i.name}`)))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Shipmate', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.shop, ...s } } })
guard(() => (q.has('parcel') ? parcel(q.get('parcel')) : app.show()))()
