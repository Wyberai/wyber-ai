import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', date = null
const cash = (c) => money(c, currency)
const STAGES = ['ordered', 'mixing', 'proving', 'baked']
const weight = (g) => (g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${g} g`)

function orderForm(products, min, send, label) {
  const qty = products.map((p) => input('q-' + p.id, { type: 'number', min: 0, value: 0, 'aria-label': p.name }))
  return form([h('div', { class: 'row' }, field('Name', input('customer', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Collect on', input('date', { type: 'date', value: min, min }))), products.map((p, i) => h('label', { class: 'line' }, h('span', {}, h('b', {}, p.name), ` ${cash(p.price)}`, h('small', {}, ` contains ${p.allergens}`)), qty[i])), field('Note', input('note'))], label, (v) => send({ customer: v.customer, email: v.email, date: v.date, note: v.note, items: products.map((p) => ({ product: p.id, qty: Number(v['q-' + p.id]) })) }))
}

const screens = {
  bake: { label: 'Bake', async render(state) {
    const d = await api('/day' + (date ? '?date=' + date : ''))
    date = d.date; currency = d.currency
    const post = async (what, body) => { await api(`/days/${d.date}/${what}`, 'POST', body); await state.show() }
    const spare = d.products.filter((p) => !d.rows.some((r) => r.product === p.id))
    return [head('Bake sheet', input('date', { type: 'date', value: d.date, onchange: guard(async (e) => { date = e.target.value; await state.show() }) }), h('button', { onclick: () => window.print() }, 'Print')), d.short.length > 0 && h('div', { class: 'card short' }, 'Short for orders: ', d.short.map((s) => `${s.short} × ${s.name}`).join(', ')),
      h('div', { class: 'racks' }, d.rows.map((r) => h('article', { class: 'loaf ' + r.stage }, h('div', { class: 'row' }, h('b', { class: 'count' }, r.total), h('div', {}, h('b', {}, r.name), h('small', {}, `${r.ordered} ordered + ${r.extra} shop · ${r.allergens}`))), h('div', { class: 'heat' }, STAGES.map((s, i) => h('i', { class: i <= STAGES.indexOf(r.stage) ? 'on' : '' }, s))), h('ul', {}, r.ingredients.map(([n, g]) => h('li', {}, n, h('b', {}, weight(g))))), r.made != null && badge(`${r.made} baked`, r.made < r.ordered ? 'bad' : 'good'), h('div', { class: 'row' }, r.stage !== 'baked' && h('button', { class: 'primary', onclick: guard(async () => { const next = STAGES[STAGES.indexOf(r.stage) + 1]; let made; if (next === 'baked') { made = prompt('How many came out?', r.total); if (made == null) return made = Number(made) } await post('advance', { product: r.product, made }) }) }, '→ ' + STAGES[STAGES.indexOf(r.stage) + 1]), r.stage === 'ordered' && h('button', { onclick: guard(async () => { const extra = prompt('Extra for the shop', r.extra); if (extra != null) await post('extra', { product: r.product, extra: Number(extra) }) }) }, 'Shop extra'))))),
      spare.length > 0 && h('div', { class: 'row' }, 'Add for the shop: ', spare.map((p) => h('button', { onclick: guard(async () => { const extra = prompt(`How many ${p.name}?`, 10); if (extra) await post('extra', { product: p.id, extra: Number(extra) }) }) }, p.name))),
      h('h2', {}, 'Weigh out'), table(['Ingredient', 'Total'], d.ingredients.map(([n, g]) => tr([n, weight(g)])), 'Nothing to weigh yet.')]
  } },
  orders: { label: 'Orders', async render(state) {
    const d = await api('/day' + (date ? '?date=' + date : ''))
    currency = d.currency
    const add = () => { const x = dialog('New order', orderForm(d.products, d.date, async (v) => { await api('/orders', 'POST', v); x.close(); date = v.date; await state.show() }, 'Save order')) }
    return [head(`Orders for ${d.date}`, h('a', { href: '/?shop', target: '_blank' }, 'Order page'), h('button', { class: 'primary', onclick: add }, 'New order')), table(['Customer', 'Order', 'Total', '', ''], d.orders.map((o) => tr([o.customer, o.items.map((i) => `${i.qty} × ${i.name}`).join(', ') + (o.note ? ` (${o.note})` : ''), cash(o.total), badge(o.state, o.state === 'collected' ? 'good' : o.state === 'cancelled' ? 'bad' : ''), o.state === 'ordered' && h('button', { onclick: guard(async () => { await api(`/orders/${o.id}/collect`, 'POST', {}); await state.show() }) }, 'Collected and paid')])), 'No orders for that day.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const d = await api('/day')
    currency = d.currency
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Bakery'), form([field('Name', input('bakery', { value: state.data.bakery, required: true })), field('Orders close at, hour of day', input('cutoff', { type: 'number', min: 0, max: 24, value: state.data.cutoff })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add or change a recipe'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Batch makes', input('per', { type: 'number', value: 10 })), field('Days’ notice', input('lead', { type: 'number', value: 1 }))), field('Allergens', input('allergens', { required: true })), field('Recipe: ingredient | grams', h('textarea', { name: 'recipe', rows: 5, placeholder: 'Flour | 5000\nWater | 3500' }))], 'Save recipe', async (v) => { await api('/products', 'POST', { ...v, price: toCents(v.price), per: Number(v.per), lead: Number(v.lead), recipe: v.recipe.split('\n').filter((x) => x.trim()).map((x) => { const [n, g] = x.split('|'); return [n.trim(), Number(g)] }) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function shopPage() {
  const m = await api('/public/menu')
  currency = m.currency
  const min = m.products.map((p) => p.from).sort().at(-1) ?? m.today
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, m.bakery), h('p', {}, `Order ahead. Earliest collection ${min}.`), h('div', { class: 'card' }, orderForm(m.products, min, async (v) => { const r = await api('/public/order', 'POST', v); location.search = '?order=' + r.token }, 'Place order'))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  currency = o.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.bakery), h('h1', {}, `${o.customer}, ${o.date}`), o.items.map((i) => h('p', {}, `${i.qty} × ${i.name} `, h('small', {}, `contains ${i.allergens}`))), h('b', {}, cash(o.total) + ' to pay on collection'), badge(o.state, o.state === 'cancelled' ? 'bad' : 'good'), o.state === 'ordered' && h('button', { onclick: guard(async () => { if (confirm('Cancel this order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel order')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Bakeplan', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.bakery, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
