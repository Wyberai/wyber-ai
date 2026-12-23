import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { today: 'good', 'pre-order': 'warn', seasonal: 'good', ordered: 'warn', packed: 'good', collected: 'good', cancelled: 'bad' }
const blanket = () => h('div', { class: 'blanket' }, ['🥖', '🧀', '🍓', '🍋'].map((e, i) => h('span', { style: `--i:${i}` }, e)))

async function menuPage(date) {
  const d = await api('/public/menu' + (date ? '?date=' + date : ''))
  const when = input('date', { type: 'date', value: d.date, min: d.first })
  when.addEventListener('change', guard(() => menuPage(when.value)))
  const buy = (p) => () => { const x = dialog(`${p.name}, ${d.date}`, form([h('div', { class: 'row' }, field('How many', input('qty', { type: 'number', value: 1, min: 1, max: p.left })), field('Collect at', select('slot', d.slots.map((s) => [s, s]), d.slots[0]))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Card to tuck in', input('card'))], 'Order', async (v) => { const r = await api('/public/order', 'POST', { hamper: p.id, date: d.date, slot: v.slot, qty: Number(v.qty), name: v.name, email: v.email, card: v.card }); x.close(); location.search = '?order=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, blanket(), h('h1', {}, d.shop), h('p', {}, `Hampers packed this morning. Order by ${d.cutoff} for today.`), h('div', { class: 'card' }, field('For which day?', when)), h('div', { class: 'hampers' }, d.hampers.map((p) => h('article', { class: 'card stack' }, h('h2', {}, p.name), h('small', {}, p.about), h('b', {}, `${money(p.price, d.currency)} · feeds ${p.feeds}`), h('small', {}, p.contents.join(', ')), p.allergens.length > 0 && badge(`contains ${p.allergens.join(', ')}`, 'warn'), badge(p.left ? p.stage : 'sold out', p.left ? tone[p.stage] : 'bad'), h('button', { class: 'primary', disabled: !p.left, onclick: buy(p) }, 'Order'))))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, blanket(), h('div', { class: 'card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), h('b', {}, `${o.qty} × ${o.hamper}`), h('p', {}, `${o.date} at ${o.slot}`), badge(o.state, tone[o.state]), h('small', {}, o.contents.join(', ')), o.allergens.length > 0 && h('small', {}, `Contains ${o.allergens.join(', ')}`), o.card && h('p', {}, `Card: ${o.card}`), h('p', {}, `${money(o.total, o.currency)}${o.paid ? ' paid' : ' at collection'}`), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  pack: { label: 'Packing', async render(state) {
    const d = await api('/kitchen' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path) => { await api(path, 'POST', {}); await state.show() }
    return [head('Packing', when, h('a', { href: '/?menu', target: '_blank' }, 'Order page')), h('div', { class: 'hampers' }, d.orders.map((o) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, o.slot), badge(o.state, tone[o.state])), h('b', {}, `${o.ref}: ${o.qty} × ${o.hamper_name}`), h('small', {}, `${o.name}, ${o.email}`), o.card && h('small', {}, `Card: ${o.card}`), h('div', { class: 'row' }, d.date === d.today && o.state !== 'collected' && h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/next`)) }, o.state === 'ordered' ? 'Packed' : 'Collected'), !o.paid && h('button', { onclick: guard(() => post(`/orders/${o.id}/paid`)) }, `Paid ${money(o.total, d.currency)}`)))), !d.orders.length && h('p', { class: 'muted' }, 'No orders for this day.'))]
  } },
  pantry: { label: 'Pantry', async render(state) {
    const d = await api('/kitchen' + (state.date ? '?date=' + state.date : ''))
    const boss = state.me.role === 'owner'
    const save = async (path, body) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const coming = (p) => () => { const n = input('qty', { type: 'number', value: p.have, min: 0 }); const x = dialog(`${p.name} on ${d.date}`, form([field('How many are coming', n)], 'Save', async () => { const r = await save('/stock', { date: d.date, item: p.id, qty: Number(n.value) }); x.close(); if (r.short) toast(`${r.short} short for orders already taken: ring them`, 'bad') })) }
    return [head(`Pantry, ${d.date}`), table(['Ingredient', 'Needed', 'Coming', 'Allergens', ''], d.pantry.map((p) => tr([p.name, p.needed, badge(String(p.have), p.needed > p.have ? 'bad' : ''), p.allergens, h('button', { onclick: coming(p) }, 'Change')])), 'Nothing listed.'), h('h2', {}, 'Can still pack'), table(['Hamper', 'More'], d.hampers.map((x) => tr([x.name, x.left])), 'None on sale that day.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Ingredient', input('name', { required: true })), field('Usually a day', input('daily', { type: 'number', value: 20 })), field('Allergens', input('allergens')))], 'Add or update ingredient', (v) => save('/pantry', { ...v, daily: Number(v.daily) }))), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Hamper', input('name', { required: true })), field('Feeds', input('feeds', { type: 'number', value: 2 })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Sold from', input('from_date', { type: 'date' })), field('Until', input('to_date', { type: 'date' })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Not sold')), field('About', input('about', { required: true })), field('What goes in, one a line like "2 Brownie"', h('textarea', { name: 'recipe', rows: 4, required: true }))], 'Add or update hamper', (v) => save('/hampers', { ...v, feeds: Number(v.feeds), price: toCents(v.price), off: !!v.off })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Same-day cut-off', input('cutoff', { type: 'time', value: s.cutoff })), field('Collection times', input('slots', { value: s.slots })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Picnic Press', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
