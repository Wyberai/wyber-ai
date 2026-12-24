import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const SIZES = ['XS', 'S', 'M', 'L', 'XL']
const tone = { 'in stock': 'good', 'pre-order': 'warn', 'final run': 'bad', 'sold out': '', closed: '' }
const swatch = (g) => h('div', { class: 'cloth', style: `--c:${g.colour}` })

async function shopPage() {
  const s = await api('/public/shop')
  const buy = (g, size) => () => { const d = dialog(`${g.name}, ${size}`, form([h('p', {}, g.mode === 'preorder' ? `Made only if ${g.minimum} are ordered by ${g.closes}. Nothing is charged unless it is.` : g.mode === 'final' ? 'Final run: no returns.' : `Returns within ${s.returnDays} days.`), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Address', input('address', { required: true }))], g.mode === 'preorder' ? 'Pre-order' : 'Order, pay by invoice', async (v) => { const r = await api('/public/order', 'POST', { ...v, garment: g.id, size }); d.close(); location.search = '?order=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.label), h('p', {}, 'Small runs in natural fibres.'), h('div', { class: 'rail' }, s.garments.map((g, i) => h('article', { class: 'hang', style: `--i:${i}` }, swatch(g), h('h2', {}, g.name), h('small', {}, `${g.fabric} · ${g.care}`), h('div', { class: 'row' }, h('b', {}, money(g.price, s.currency)), badge(g.stage, tone[g.stage])), g.mode === 'preorder' && h('div', { class: 'meter' }, h('i', { style: `width:${Math.min(100, (g.pre / g.minimum) * 100)}%` }), h('span', {}, `${g.pre} of ${g.minimum}`)), h('div', { class: 'row' }, g.sizes.map((x) => h('button', { class: 'size' + (x.last ? ' last' : ''), disabled: !x.available, title: x.last ? 'Last one' : '', onclick: buy(g, x.size) }, x.size))))))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const send = async (body) => orderPage(token, await api('/public/order/' + token, 'POST', body))
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.label), h('h1', {}, o.ref), h('p', {}, `${o.garment}, ${o.size} · ${money(o.price, o.currency)}`), badge(o.state, ['cancelled', 'returned'].includes(o.state) ? 'warn' : 'good'), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel your pre-order?')) await send({ action: 'cancel' }) }) }, 'Cancel'), o.canReturn && form([field('Why are you returning it?', select('reason', [['too small', 'Too small'], ['too big', 'Too big'], ['not as expected', 'Not as expected'], ['faulty', 'Faulty']], 'too small'))], 'Start return', (v) => send({ action: 'return', ...v }))))
}

const screens = {
  orders: { label: 'Orders', async render(state) {
    const d = await api('/studio')
    const post = async (o, what, body = {}) => { await api(`/orders/${o.id}/${what}`, 'POST', body); await state.show() }
    return [head('Orders', h('a', { href: '/?shop', target: '_blank' }, 'Shop page'), h('button', { onclick: () => window.print() }, 'Print')), table(['Ref', 'Garment', 'Size', 'Name and address', 'State', ''], d.orders.map((o) => tr([o.ref, o.garment_name, o.size, `${o.name}, ${o.address}`, badge(o.state, o.state === 'to send' ? 'warn' : o.state === 'return asked' ? 'bad' : ''), o.state === 'to send' ? h('button', { class: 'primary', onclick: guard(() => post(o, 'send')) }, 'Sent') : o.state === 'return asked' ? h('div', { class: 'row' }, h('small', {}, o.reason), h('button', { onclick: guard(() => post(o, 'received', { restock: true })) }, 'Back to stock'), h('button', { onclick: guard(() => post(o, 'received', { restock: false })) }, 'Write off')) : ''])), 'No orders.')]
  } },
  rail: { label: 'Rail', async render(state) {
    const d = await api('/studio')
    const boss = state.me.role === 'owner'
    const receive = (g) => () => { const x = dialog(`${g.name} received`, form([h('div', { class: 'row' }, SIZES.map((s) => field(s, input(s, { type: 'number', value: 0 }))))], 'Add to stock', async (v) => { await api(`/garments/${g.id}/made`, 'POST', Object.fromEntries(SIZES.map((s) => [s, Number(v[s])]))); x.close(); await state.show() })) }
    const decide = (g, go) => guard(async () => { if (confirm(go ? `Make ${g.name} for ${g.pre} orders?` : `Cancel the ${g.name} run and tell everyone?`)) { await api(`/garments/${g.id}/decide`, 'POST', { go }); await state.show() } })
    return [head('Rail'), table(['Garment', ...SIZES, 'Status', ''], d.garments.map((g) => tr([g.name, ...g.sizes.map((s) => s.qty), h('div', {}, badge(g.stage, tone[g.stage]), g.mode === 'preorder' && h('small', {}, ` ${g.pre}/${g.minimum} to ${g.closes}`)), h('div', { class: 'row' }, h('button', { onclick: receive(g) }, 'Receive'), boss && g.mode === 'preorder' && h('button', { class: 'primary', onclick: decide(g, true) }, 'Make it'), boss && g.mode === 'preorder' && h('button', { onclick: decide(g, false) }, 'Cancel run'))])), 'No garments.'), h('h2', {}, 'Returns by size'), table(['Garment', 'Size', 'Sold', 'Returned'], d.fit.map((f) => tr([f.name, f.size, f.sold, f.back])), 'Nothing sold yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Sold as', select('mode', [['stock', 'Stock'], ['final', 'Final run'], ['preorder', 'Pre-order']], 'stock')), field('Colour', input('colour', { type: 'color', value: '#667788' }))), h('div', { class: 'row' }, field('Fabric', input('fabric', { required: true })), field('Care', input('care', { required: true }))), h('div', { class: 'row' }, field('Pre-order minimum', input('minimum', { type: 'number', value: 20 })), field('Pre-order closes', input('closes', { type: 'date', value: d.today })))], 'Add or update garment', async (v) => { await api('/garments', 'POST', { ...v, price: toCents(v.price), minimum: Number(v.minimum) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Label'), form([field('Name', input('label', { value: s.label, required: true })), h('div', { class: 'row' }, field('Return window, days', input('returnDays', { type: 'number', value: s.returnDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Thread & Tide', screens, load: async () => { const s = await api('/settings'); return { title: s.label, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
