import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in stock': 'good', low: 'warn', 'sold out': 'bad', new: 'warn', posted: 'good', cancelled: 'bad' }
const cup = () => h('div', { class: 'brew' }, h('i'), h('i'), h('span', {}, '🫖'))
const mins = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

async function shopPage() {
  const d = await api('/public/teas')
  const basket = []
  const side = h('div', { class: 'card stack' })
  const total = () => basket.reduce((s, b) => s + b.price * b.qty, 0)
  const drawBasket = () => swap(side, h('h2', {}, 'Basket'), basket.map((b, i) => h('div', { class: 'row' }, h('span', {}, `${b.qty} × ${b.grams} g ${b.name}`), h('button', { onclick: () => { basket.splice(i, 1); drawBasket() } }, '×'))), h('b', {}, `${money(total(), d.currency)}${basket.length && total() < d.freeOver ? ` + ${money(d.postage, d.currency)} post` : ''}`), h('small', {}, `Free post over ${money(d.freeOver, d.currency)}`), basket.length > 0 && form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Address', input('address', { required: true })), field('Send again', select('every', [['0', 'Just once'], ['4', `Every 4 weeks, ${d.subOff}% off`], ['8', `Every 8 weeks, ${d.subOff}% off`]], '0'))], 'Order', async (v) => { const r = await api('/public/order', 'POST', { ...v, every: Number(v.every), items: basket.map(({ tea, grams, qty }) => ({ tea, grams, qty })) }); location.search = '?order=' + r.token }))
  const add = (t, s) => () => { const found = basket.find((b) => b.tea === t.id && b.grams === s.grams); if (found) found.qty++; else basket.push({ tea: t.id, name: t.name, grams: s.grams, price: s.price, qty: 1 }); drawBasket(); toast(`${t.name} added`) }
  drawBasket()
  swap(root, h('div', { class: 'page stack' }, cup(), h('h1', {}, d.shop), h('p', {}, 'Leaf tea with tasting notes, sent from the newest orders first.'), h('div', { class: 'shelf' }, d.teas.map((t) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t.name), badge(t.stage, tone[t.stage])), h('small', {}, `${t.kind} · ${t.origin}${t.stars ? ` · ${t.stars}★ (${t.ratings})` : ''}`), h('p', {}, t.notes), h('small', {}, `${t.temp}°C for ${mins(t.secs)}`), h('div', { class: 'row' }, t.sizes.map((s) => h('button', { disabled: !s.ok, onclick: add(t, s) }, `${s.grams} g ${money(s.price, d.currency)}`)))))), side))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const send = async (body) => orderPage(token, await api('/public/order/' + token, 'POST', body))
  const timer = (secs) => { const b = h('button', { onclick: () => { let left = secs; b.disabled = true; const t = setInterval(() => { left--; b.textContent = left > 0 ? mins(left) : 'Pour it now'; if (left <= 0) { clearInterval(t); b.disabled = false } }, 1000) } }, `Brew timer ${mins(secs)}`); return b }
  swap(root, h('div', { class: 'page stack' }, cup(), h('div', { class: 'card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, tone[o.state]), o.lines.map((l) => h('div', { class: 'stack' }, h('b', {}, `${l.qty} × ${l.grams} g ${l.name}`), h('small', {}, `${l.temp}°C`), h('div', { class: 'row' }, timer(l.secs), o.state === 'posted' && !l.stars && [1, 2, 3, 4, 5].map((n) => h('button', { onclick: guard(() => send({ action: 'rate', tea: l.tea, stars: n })) }, `${n}★`)), l.stars && h('span', {}, `${l.stars}★`)))), h('p', {}, `${money(o.goods, o.currency)} + ${money(o.post, o.currency)} post`), o.every > 0 && h('div', { class: 'row' }, h('span', {}, `Next box ${o.next}, every ${o.every} weeks`), h('button', { onclick: guard(() => send({ action: 'stop' })) }, 'Stop')))))
}

const screens = {
  orders: { label: 'Orders', async render(state) {
    const d = await api('/counter')
    const step = (o, s) => guard(async () => { await api(`/orders/${o.id}/${s}`, 'POST', {}); await state.show() })
    return [head('Orders', h('a', { href: '/?shop', target: '_blank' }, 'Public shop')), table(['Ref', 'Name', 'Pouches (lot)', 'Total', 'State', ''], d.orders.map((o) => tr([o.ref, `${o.name}${o.every ? ` · every ${o.every}w` : ''}`, o.lines.map((l) => `${l.qty}×${l.grams}g ${l.name} [${l.lots}]`).join(', '), money(o.goods + o.post, d.currency), badge(o.state, tone[o.state]), o.state === 'new' ? h('div', { class: 'row' }, !o.paid && h('button', { onclick: step(o, 'paid') }, 'Paid'), o.paid ? h('button', { class: 'primary', onclick: step(o, 'post') }, 'Posted') : null, h('button', { onclick: step(o, 'cancel') }, 'Cancel')) : ''])), 'No orders yet.')]
  } },
  stock: { label: 'Stock', async render(state) {
    const d = await api('/counter')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Stock'), h('div', { class: 'shelf' }, d.teas.map((t) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, t.name), badge(t.stage, tone[t.stage])), h('b', {}, `${t.stock} g`), t.lots.map((l) => h('small', {}, `${l.code}: ${l.left_} g, best before ${l.best_before}`))))), h('div', { class: 'card' }, h('h2', {}, 'A delivery'), form([h('div', { class: 'row' }, field('Tea', select('tea', d.teas.map((t) => [t.id, t.name]), d.teas[0]?.id)), field('Lot code', input('code', { required: true })), field('Grams', input('grams', { type: 'number', value: 1000 })), field('Best before', input('best_before', { type: 'date', required: true })))], 'Book in', (v) => post('/lots', { ...v, grams: Number(v.grams) }))), state.me.role === 'owner' && h('div', { class: 'card' }, h('h2', {}, 'Tea'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Kind', input('kind', { value: 'Black' })), field('Origin', input('origin', { required: true })), field('Price per 100 g', input('per100', { type: 'number', step: '0.01', required: true }))), h('div', { class: 'row' }, field('Tasting notes', input('notes', { required: true })), field('Water °C', input('temp', { type: 'number', value: 95 })), field('Seconds', input('secs', { type: 'number', value: 180 })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Hidden'))], 'Save tea', (v) => post('/teas', { ...v, per100: toCents(v.per100), temp: Number(v.temp), secs: Number(v.secs), off: !!v.off })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Postage, cents', input('postage', { type: 'number', value: s.postage })), field('Free post over, cents', input('freeOver', { type: 'number', value: s.freeOver })), field('Low under, grams', input('lowGrams', { type: 'number', value: s.lowGrams })), field('Subscriber discount %', input('subOff', { type: 'number', value: s.subOff })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Kettlewell Teas', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
