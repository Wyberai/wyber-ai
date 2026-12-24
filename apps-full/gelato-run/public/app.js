import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { churned: 'good', low: 'warn', gone: 'bad', seasonal: '' }
const scoop = (colour, i) => h('div', { class: 'cone', style: `--c:${colour};--i:${i}` }, h('i'), h('b'))

async function menuPage() {
  const d = await api('/public/menu')
  const inputs = d.flavours.map((f) => [f, input(f.id, { type: 'number', min: 0, value: 0, disabled: ['gone', 'seasonal'].includes(f.stage) })])
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.shop), h('p', {}, 'Churned this week, delivered still frozen.'), form([h('div', { class: 'freezer' }, inputs.map(([f, box], i) => h('article', { class: 'card stack' }, scoop(f.colour, i), h('h2', {}, f.name), h('small', {}, f.about), h('small', {}, f.allergens ? `Contains ${f.allergens}` : 'No listed allergens'), h('div', { class: 'row' }, h('b', {}, `${money(f.price, d.currency)} a tub`), badge(f.stage, tone[f.stage])), field('Tubs', box)))), h('div', { class: 'card stack' }, d.runs.length ? h('div', { class: 'row' }, field('When', select('run', d.runs.map((r) => [`${r.date}|${r.hour}`, `${r.date}, ${r.hour}:00`]), '')), field('Area', select('area', d.areas.map((a) => [a.id, `${a.name} (${money(a.fee, d.currency)})`]), d.areas[0]?.id))) : h('p', {}, 'No runs left to order for.'), field('Address', input('address', { required: true })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))))], 'Order', async (v) => { const [date, hour] = String(v.run).split('|'); const tubs = Object.fromEntries(inputs.filter(([, b]) => Number(b.value) > 0).map(([f, b]) => [f.id, Number(b.value)])); const r = await api('/public/order', 'POST', { ...v, date, hour: Number(hour), tubs }); location.search = '?order=' + r.token })))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, o.state === 'cancelled' ? 'bad' : 'good'), h('p', {}, `${o.date}, leaves at ${o.hour}:00`), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.flavour}`)), h('b', {}, money(o.total, o.currency)), o.state === 'placed' && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  van: { label: 'Van', async render(state) {
    const d = await api('/kitchen')
    const move = (o, to) => guard(async () => { await api(`/orders/${o.id}/move`, 'POST', { to }); await state.show() })
    const keys = [...new Set(d.orders.map((o) => `${o.date} ${o.hour}:00`))]
    return [head('Van runs', h('a', { href: '/?menu', target: '_blank' }, 'Order page'), h('button', { onclick: () => window.print() }, 'Print')), keys.map((k) => { const list = d.orders.filter((o) => `${o.date} ${o.hour}:00` === k); return h('section', { class: 'stack' }, h('h2', {}, `${k} · ${list.reduce((s, o) => s + o.tubs, 0)} of ${d.capacity} tubs`), table(['Ref', 'Address', 'Who', 'Tubs', 'Total', ''], list.map((o) => tr([o.ref, `${o.address}, ${o.area_name}`, `${o.name}, ${o.phone}`, o.lines.map((l) => `${l.qty} ${l.flavour}`).join(', '), money(o.total, d.currency), o.state === 'placed' ? h('button', { class: 'primary', onclick: move(o, 'on the van') }, 'Load') : o.state === 'on the van' ? h('button', { class: 'primary', onclick: move(o, 'delivered') }, 'Delivered') : badge('delivered', 'good')])), '')) }), !keys.length && h('p', { class: 'muted' }, 'No orders yet.')]
  } },
  freezer: { label: 'Freezer', async render(state) {
    const d = await api('/kitchen')
    const boss = state.me.role === 'owner'
    return [head('Freezer'), table(['Flavour', 'Made', 'Use by', 'Left', ''], d.batches.map((b) => tr([b.flavour_name, b.made, b.use_by, `${b.left} of ${b.tubs}`, h('button', { onclick: guard(async () => { if (confirm(`Bin ${b.left} tubs?`)) { await api(`/batches/${b.id}/bin`, 'POST', {}); await state.show() } }) }, 'Bin')])), 'The freezer is empty.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Flavour', select('flavour', d.flavours.map((f) => [f.id, f.name]), d.flavours[0]?.id)), field('Tubs', input('tubs', { type: 'number', value: 12 })))], 'Record a churn', async (v) => { await api('/batches', 'POST', { ...v, tubs: Number(v.tubs) }); await state.show() })), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Flavour', input('name', { required: true })), field('Price a tub', input('price', { type: 'number', step: '0.01', required: true })), field('Colour', input('colour', { type: 'color', value: '#f2c4c4' }))), h('div', { class: 'row' }, field('About', input('about', { required: true })), field('Allergens', input('allergens')), field('Season', input('season', { placeholder: 'leave empty if all year' })))], 'Add or update flavour', async (v) => { await api('/flavours', 'POST', { ...v, price: toCents(v.price) }); await state.show() })), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Delivery area', input('name', { required: true })), field('Fee', input('fee', { type: 'number', step: '0.01', value: 2 })))], 'Add or update area', async (v) => { await api('/areas', 'POST', { ...v, fee: toCents(v.fee) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Run hours, comma separated', input('runs', { value: s.runs })), field('Tubs a run', input('capacity', { type: 'number', value: s.capacity }))), h('div', { class: 'row' }, field('Keeps for, days', input('life', { type: 'number', value: s.life })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Gelato Run', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
