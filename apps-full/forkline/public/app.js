import { $, h, api, toast, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { available: '', popular: 'good', limited: 'warn', 'sold out': 'bad' }
const basket = new Map()

async function shop() {
  const count = [...basket.values()].reduce((a, b) => a + b, 0)
  const base = await api('/public/menu')
  const prep = Math.max(10, ...base.menu.filter((d) => basket.has(d.id)).map((d) => d.minutes))
  const m = await api(`/public/menu?count=${count || 1}&prep=${prep}`)
  currency = m.currency
  const change = (d, by) => guard(async () => { const n = Math.max(0, (basket.get(d.id) ?? 0) + by); if (d.left != null && n > d.left) return toast(`Only ${d.left} left`, 'bad'); n ? basket.set(d.id, n) : basket.delete(d.id); await shop() })
  const total = m.menu.reduce((a, d) => a + (basket.get(d.id) ?? 0) * d.price, 0)
  const open = m.slots.filter((s) => s.fits)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, m.kitchen), h('p', {}, 'Order now, collect hot.'), h('div', { class: 'menu' }, m.menu.map((d, i) => h('article', { class: 'dish ' + d.stage.replace(' ', '-'), style: `--i:${i}` }, h('div', { class: 'row' }, h('b', {}, d.name), badge(d.stage, tone[d.stage])), h('p', {}, d.about), h('small', {}, `${d.minutes} min · contains ${d.allergens}${d.left != null ? ` · ${d.left} left` : ''}`), h('div', { class: 'row' }, h('b', { class: 'price' }, cash(d.price)), basket.has(d.id) && h('button', { onclick: change(d, -1), 'aria-label': 'Remove one ' + d.name }, '−'), basket.has(d.id) && h('b', {}, basket.get(d.id)), d.stage !== 'sold out' && h('button', { class: 'primary', onclick: change(d, 1) }, 'Add'))))),
    count > 0 && h('div', { class: 'card ticket' }, h('h2', {}, `Your order · ${cash(total)}`), open.length ? form([h('div', { class: 'row' }, field('Collect at', select('slot', open.map((s) => [s.slot, s.time]), open[0].slot)), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Note', input('note'))], 'Place order, pay on collection', async (v) => { const r = await api('/public/order', 'POST', { ...v, slot: Number(v.slot), items: [...basket].map(([dish, qty]) => ({ dish, qty })) }); basket.clear(); location.search = '?order=' + r.token }) : h('p', {}, 'No pickup times left today.'))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  currency = o.currency
  const steps = ['received', 'cooking', 'ready', 'collected']
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.kitchen), h('div', { class: 'number' }, o.number), h('h1', {}, o.state === 'ready' ? 'Ready to collect' : o.state === 'cancelled' ? 'Cancelled' : `Collect at ${o.time}`), h('div', { class: 'steps' }, steps.map((s, i) => h('span', { class: i <= steps.indexOf(o.state) ? 'on' : '' }, s))), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.name}`)), h('b', {}, cash(o.total)), o.state === 'received' && h('button', { onclick: guard(async () => { if (confirm('Cancel this order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel order'), ['received', 'cooking'].includes(o.state) && h('button', { onclick: guard(() => orderPage(token)) }, 'Refresh')))
}

const NEXT = { received: 'Start cooking', cooking: 'Ready', ready: 'Collected' }
const screens = {
  kitchen: { label: 'Kitchen', async render(state) {
    const d = await api('/kitchen')
    currency = d.currency
    return [head('Kitchen', h('a', { href: '/?shop', target: '_blank' }, 'Shop page'), h('button', { onclick: guard(() => state.show()) }, 'Refresh')), h('div', { class: 'rail' }, ['received', 'cooking', 'ready'].map((s) => h('section', {}, h('h2', {}, s), d.orders.filter((o) => o.state === s).map((o) => h('div', { class: 'slip' }, h('div', { class: 'row' }, h('b', {}, `#${o.number}`), h('b', {}, o.time), h('span', {}, o.name)), o.lines.map((l) => h('div', {}, `${l.qty} × ${l.name}`)), o.note && h('em', {}, o.note), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { await api(`/orders/${o.id}/advance`, 'POST', {}); await state.show() }) }, NEXT[s]), s === 'received' && h('button', { onclick: guard(async () => { if (confirm(`Cancel order ${o.number}?`)) { await api(`/orders/${o.id}/cancel`, 'POST', {}); await state.show() } }) }, 'Cancel')))))))]
  } },
  menu: { label: 'Menu', async render(state) {
    const d = await api('/kitchen')
    currency = d.currency
    const boss = state.me.role === 'owner'
    return [head('Menu'), table(['Dish', 'Price', 'Minutes', 'Portions a day', 'Today', ''], d.menu.map((x) => tr([x.name, cash(x.price), x.minutes, x.daily ?? 'no limit', badge(x.stage, tone[x.stage]), h('button', { onclick: guard(async () => { await api(`/dishes/${x.id}/off`, 'POST', { off: !x.off }); await state.show() }) }, x.off ? 'Back on' : 'Sold out')])), 'No dishes yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Dish', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Minutes', input('minutes', { type: 'number', value: 15 })), field('Portions a day (blank = no limit)', input('daily', { type: 'number' }))), field('Description', input('about')), field('Allergens', input('allergens', { required: true }))], 'Add or update dish', async (v) => { await api('/dishes', 'POST', { ...v, price: toCents(v.price), minutes: Number(v.minutes), daily: v.daily === '' ? '' : Number(v.daily) }); await state.show() }))]
  } },
  sales: { label: 'Today', async render() {
    const d = await api('/kitchen')
    currency = d.currency
    return [head('Today'), h('div', { class: 'stats' }, stat('Orders', d.takings.orders), stat('Takings', cash(d.takings.total))), bars('Dishes sold', d.takings.dishes)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Kitchen'), form([field('Name', input('kitchen', { value: s.kitchen, required: true })), h('div', { class: 'row' }, field('Opens', input('opens', { type: 'time', value: s.opens })), field('Closes', input('closes', { type: 'time', value: s.closes })), field('Dishes per 10 minutes', input('perSlot', { type: 'number', value: s.perSlot }))), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Forkline', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.kitchen, ...s } } })
guard(() => (q.has('shop') ? shop() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
